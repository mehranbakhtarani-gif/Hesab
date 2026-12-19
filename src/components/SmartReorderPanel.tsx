import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatMoney, toPersianDigits } from '../data/accountingData';
import { downloadCsvFile } from '../data/exportUtils';
import { computeInventoryReorderForecast, InventoryReorderUrgency } from '../data/inventoryReorderForecast';
import { CurrencyUnit, InventoryItem, InvoiceRecord } from '../types';

type CoveragePolicy = '1.5x' | '2x' | '3x' | 'days45';
type UrgencyFilter = 'actionable' | 'critical' | 'watchlist' | 'slow_moving' | 'all';

interface SmartReorderPanelProps {
  items: InventoryItem[];
  invoices: InvoiceRecord[];
  currencyUnit: CurrencyUnit;
}

const urgencyRank: Record<InventoryReorderUrgency, number> = {
  out_of_stock: 0, critical: 1, reorder: 2, watchlist: 3, healthy: 4,
};
const urgencyLabel: Record<InventoryReorderUrgency, string> = {
  out_of_stock: 'اتمام موجودی',
  critical: 'بحرانی',
  reorder: 'نیازمند سفارش',
  watchlist: 'نزدیک نقطه سفارش',
  healthy: 'ایمن',
};

export const SmartReorderPanel: React.FC<SmartReorderPanelProps> = ({ items, invoices, currencyUnit }) => {
  const [policy, setPolicy] = useState<CoveragePolicy>('2x');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('actionable');
  const [warehouseFilter, setWarehouseFilter] = useState('همه');
  const [categoryFilter, setCategoryFilter] = useState('همه');
  const [search, setSearch] = useState('');
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [copyFeedback, setCopyFeedback] = useState('');
  const forecast = useMemo(() => computeInventoryReorderForecast(items, invoices), [items, invoices]);
  const warehouses = useMemo(() => ['همه', ...Array.from(new Set(items.map(x => x.warehouse)))], [items]);
  const categories = useMemo(() => ['همه', ...Array.from(new Set(items.map(x => x.category)))], [items]);

  const rows = useMemo(() => items.map(item => {
    const f = forecast[item.id];
    const stock = Math.max(0, item.qtyOnHand);
    const rp = Math.max(0, item.reorderPoint);
    const days = f?.daysUntilStockout ?? null;
    let urgency: InventoryReorderUrgency = 'healthy';
    if (stock <= 0) urgency = 'out_of_stock';
    else if ((rp > 0 && stock <= rp * 0.5) || (days !== null && days <= 7)) urgency = 'critical';
    else if ((rp > 0 && stock <= rp) || (days !== null && days <= 18)) urgency = 'reorder';
    else if ((rp > 0 && stock <= rp * 1.25) || (days !== null && days <= 30)) urgency = 'watchlist';

    let targetStock = rp * 2;
    if (policy === '1.5x') targetStock = rp * 1.5;
    else if (policy === '3x') targetStock = rp * 3;
    else if (policy === 'days45') targetStock = Math.max(rp * 2, Math.round((f?.averageDailyDemand ?? 0) * 45));
    if (targetStock <= 0 && stock <= 0) targetStock = Math.max(100, Math.round((f?.averageDailyDemand ?? 0) * 30) || 100);

    const recommended = urgency === 'healthy' ? 0 : Math.max(0, Math.ceil(targetStock - stock));
    const quantity = overrides[item.id] ?? recommended;
    const unitCost = Math.max(0, item.purchasePrice ?? item.fifoUnitCost ?? 0);
    return {
      item, urgency, slowMoving: f?.slowMoving ?? false, sold: f?.netSoldQuantity ?? 0, averageDaily: f?.averageDailyDemand ?? 0,
      days, recommended, quantity, unitCost, estimatedCost: quantity * unitCost,
    };
  }).sort((a,b) => urgencyRank[a.urgency] - urgencyRank[b.urgency] || b.estimatedCost - a.estimatedCost),
  [items, forecast, policy, overrides]);

  const filtered = rows.filter(row => {
    if (urgencyFilter === 'actionable' && !['out_of_stock','critical','reorder'].includes(row.urgency)) return false;
    if (urgencyFilter === 'critical' && !['out_of_stock','critical'].includes(row.urgency)) return false;
    if (urgencyFilter === 'watchlist' && row.urgency !== 'watchlist') return false;
    if (urgencyFilter === 'slow_moving' && !row.slowMoving) return false;
    if (warehouseFilter !== 'همه' && row.item.warehouse !== warehouseFilter) return false;
    if (categoryFilter !== 'همه' && row.item.category !== categoryFilter) return false;
    if (search.trim() && !`${row.item.sku} ${row.item.name} ${row.item.warehouse} ${row.item.lotNumber}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });
  const actionable = rows.filter(r => ['out_of_stock','critical','reorder'].includes(r.urgency));
  const totalQty = actionable.reduce((sum,r) => sum + r.quantity, 0);
  const totalBudget = actionable.reduce((sum,r) => sum + r.estimatedCost, 0);
  const criticalCount = rows.filter(r => r.urgency === 'out_of_stock' || r.urgency === 'critical').length;
  const slowMovingCount = rows.filter(r => r.slowMoving).length;
  const exportRows = filtered.filter(r => r.quantity > 0);
  const requisitionHeaders = ['SKU','کالا','انبار','موجودی','نقطه سفارش','فروش خالص ۶۰روزه','میانگین مصرف روزانه','روز تا اتمام','وضعیت','مقدار پیشنهادی','بهای واحد','برآورد خرید'];
  const requisitionText = [requisitionHeaders.join('\t'), ...exportRows.map(r => [r.item.sku,r.item.name,r.item.warehouse,r.item.qtyOnHand,r.item.reorderPoint,r.sold,r.averageDaily,r.days ?? '',r.slowMoving ? 'کم‌گردش' : urgencyLabel[r.urgency],r.quantity,r.unitCost,r.estimatedCost].join('\t'))].join('\n');
  const copyRequisition = async () => {
    try { await navigator.clipboard.writeText(requisitionText); setCopyFeedback('فهرست سفارش کپی شد.'); }
    catch { setCopyFeedback('دسترسی کپی در این مرورگر فراهم نیست؛ از CSV استفاده کنید.'); }
  };
  const printRequisition = () => {
    document.body.classList.add('smart-reorder-printing');
    window.addEventListener('afterprint', () => document.body.classList.remove('smart-reorder-printing'), { once: true });
    window.print();
  };

  return (
    <>
    <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/80 dark:bg-dark-surface-container-lowest/80 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-title text-[14px] font-bold">هوشمندی سفارش مجدد · الگوی Billion</h2>
          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">تقاضای خالص ۶۰روزه، پیش‌بینی اتمام موجودی و پوشش هدف خرید</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={exportRows.length === 0} onClick={() => downloadCsvFile('hesab-smart-reorder.csv', requisitionHeaders, exportRows.map(r => [r.item.sku,r.item.name,r.item.warehouse,r.item.qtyOnHand,r.item.reorderPoint,r.sold,r.averageDaily,r.days ?? '',r.slowMoving ? 'کم‌گردش' : urgencyLabel[r.urgency],r.quantity,r.unitCost,r.estimatedCost]))} className="px-3 py-2 rounded-lg bg-light-primary dark:bg-dark-primary-container text-white text-[11px] font-semibold disabled:opacity-40">خروجی CSV</button>
          <button type="button" disabled={exportRows.length === 0} onClick={copyRequisition} className="px-3 py-2 rounded-lg border border-light-outline-variant text-[11px] font-semibold disabled:opacity-40">کپی فهرست سفارش</button>
          <button type="button" disabled={exportRows.length === 0} onClick={printRequisition} className="px-3 py-2 rounded-lg border border-light-outline-variant text-[11px] font-semibold disabled:opacity-40">چاپ فهرست سفارش</button>
        </div>
      </div>
      {copyFeedback && <p role="status" className="text-[10px] text-light-on-surface-variant">{copyFeedback}</p>}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">اقلام بحرانی</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(criticalCount)}</div></div>
        <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">اقلام نیازمند سفارش</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(actionable.length)}</div></div>
        <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">جمع مقدار سفارش</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(totalQty)}</div></div>
        <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">برآورد بودجه خرید</div><div className="text-sm font-bold sensitive-money">{formatMoney(totalBudget,currencyUnit)}</div></div>
        <div className="rounded-xl p-3 bg-light-surface-container-low dark:bg-dark-surface-container"><div className="text-[10px] text-light-on-surface-variant">اقلام کم‌گردش</div><div className="text-lg font-bold tabular-nums">{toPersianDigits(slowMovingCount)}</div></div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
        <label className="text-[10px] flex flex-col gap-1">سیاست پوشش سفارش
          <select value={policy} onChange={e => setPolicy(e.target.value as CoveragePolicy)} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-2 text-[11px]">
            <option value="1.5x">۱.۵ برابر نقطه سفارش</option><option value="2x">۲ برابر نقطه سفارش</option><option value="3x">۳ برابر نقطه سفارش</option><option value="days45">پوشش ۴۵ روز مصرف</option>
          </select>
        </label>
        <label className="text-[10px] flex flex-col gap-1">فوریت
          <select value={urgencyFilter} onChange={e => setUrgencyFilter(e.target.value as UrgencyFilter)} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-2 text-[11px]">
            <option value="actionable">نیازمند سفارش</option><option value="critical">فقط بحرانی</option><option value="watchlist">نزدیک هشدار</option><option value="slow_moving">کم‌گردش</option><option value="all">همه کالاها</option>
          </select>
        </label>
        <label className="text-[10px] flex flex-col gap-1">انبار
          <select value={warehouseFilter} onChange={e => setWarehouseFilter(e.target.value)} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-2 text-[11px]">{warehouses.map(x => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        <label className="text-[10px] flex flex-col gap-1">دسته‌بندی
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-2 text-[11px]">{categories.map(x => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        <label className="text-[10px] flex flex-col gap-1">جستجوی کالا
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="نام یا SKU" className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-2 text-[11px]"/>
        </label>
      </div>
      <div className="overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
        <table className="w-full min-w-[850px] text-[10.5px] text-right">
          <thead className="bg-light-surface-container-low dark:bg-dark-surface-container"><tr>{['کالا / SKU','انبار','موجودی','نقطه سفارش','فروش ۶۰روزه','روز تا اتمام','وضعیت','مقدار سفارش','برآورد مبلغ'].map(x => <th key={x} className="p-2.5 font-semibold">{x}</th>)}</tr></thead>
          <tbody>
            {filtered.map(row => <tr key={row.item.id} className="border-t border-light-outline-variant/70 dark:border-dark-outline-variant/70">
              <td className="p-2.5"><div className="font-semibold">{row.item.name}</div><div className="font-mono text-[9px] text-light-on-surface-variant">{row.item.sku}</div></td>
              <td className="p-2.5">{row.item.warehouse}</td><td className="p-2.5 tabular-nums">{toPersianDigits(row.item.qtyOnHand)} {row.item.unit}</td><td className="p-2.5 tabular-nums">{toPersianDigits(row.item.reorderPoint)}</td><td className="p-2.5 tabular-nums">{toPersianDigits(row.sold)}</td><td className="p-2.5 tabular-nums">{row.days === null ? '—' : toPersianDigits(row.days)}</td><td className="p-2.5"><span className="rounded-full px-2 py-1 bg-light-surface-container-high dark:bg-dark-surface-container-high">{row.slowMoving ? 'کم‌گردش' : urgencyLabel[row.urgency]}</span></td>
              <td className="p-2.5"><input type="number" min="0" step="any" aria-label={`مقدار سفارش ${row.item.name}`} value={row.quantity} onChange={e => setOverrides(prev => ({...prev,[row.item.id]:Math.max(0,Number(e.target.value)||0)}))} className="w-24 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-transparent p-1.5 tabular-nums"/></td>
              <td className="p-2.5 tabular-nums sensitive-money">{formatMoney(row.estimatedCost,currencyUnit)}</td>
            </tr>)}
            {filtered.length === 0 && <tr><td colSpan={9} className="p-5 text-center text-light-on-surface-variant">موردی با فیلتر فعلی پیدا نشد.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">مقدار سفارش قابل ویرایش است و فقط در برنامه خرید پیشنهادی اثر دارد؛ موجودی، FIFO و اسناد حسابداری را تغییر نمی‌دهد. برآورد مبلغ بر اساس بهای خرید ثبت‌شده یا بهای واحد FIFO محاسبه می‌شود.</p>
    </section>
    {createPortal(
      <div id="smart-reorder-print-area" aria-hidden="true" className="print-reorder-sheet">
        <h1>فهرست سفارش پیشنهادی</h1><p>بر اساس فیلترهای فعلی برنامه سفارش مجدد</p>
        <table><thead><tr>{['SKU','کالا','انبار','موجودی','نقطه سفارش','فروش خالص ۶۰روزه','روز تا اتمام','وضعیت','مقدار سفارش','برآورد خرید'].map(x => <th key={x}>{x}</th>)}</tr></thead>
          <tbody>{exportRows.map(row => <tr key={row.item.id}><td>{row.item.sku}</td><td>{row.item.name}</td><td>{row.item.warehouse}</td><td>{row.item.qtyOnHand} {row.item.unit}</td><td>{row.item.reorderPoint}</td><td>{row.sold}</td><td>{row.days ?? '—'}</td><td>{row.slowMoving ? 'کم‌گردش' : urgencyLabel[row.urgency]}</td><td>{row.quantity}</td><td>{formatMoney(row.estimatedCost,currencyUnit)}</td></tr>)}</tbody>
        </table>
      </div>,
      document.body
    )}
    </>
  );
};
