import React, { useMemo, useState } from 'react';
import type { InventoryItem, PartyRecord, RbacPermissions } from '../types';
import {
  type PurchaseOrderRecord,
} from '../data/purchaseOrders';

interface PurchaseOrdersWorkspaceProps {
  orders: PurchaseOrderRecord[];
  inventory: InventoryItem[];
  parties: PartyRecord[];
  permissions: RbacPermissions;
  onCreate: (input: {
    orderNumber: string;
    supplierPartyId: string;
    lines: Array<{ inventoryItemId: string; quantity: number; estimatedUnitCost: number }>;
    notes: string;
  }) => void | boolean | Promise<void | boolean>;
  onApprove: (orderId: string) => void | Promise<void>;
  onOrder: (orderId: string, expectedDate: string) => void | Promise<void>;
  onCancel: (orderId: string) => void | Promise<void>;
  onReceive: (input: {
    orderId: string;
    inventoryItemId: string;
    quantity: number;
    unitCost: number;
    receivedDate: string;
    referenceDoc: string;
  }) => Promise<void>;
}

export const PurchaseOrdersWorkspace: React.FC<PurchaseOrdersWorkspaceProps> = ({
  orders, inventory, parties, permissions, onCreate, onApprove, onOrder, onCancel, onReceive,
}) => {
  const vendors = useMemo(() => parties.filter((party) => party.partyType === 'vendor' || party.partyType === 'both'), [parties]);
  const [orderNumber, setOrderNumber] = useState('');
  const [supplierPartyId, setSupplierPartyId] = useState(vendors[0]?.id ?? '');
  const [orderLines, setOrderLines] = useState<Array<{ inventoryItemId: string; quantity: string; estimatedUnitCost: string }>>([{ inventoryItemId: inventory[0]?.id ?? '', quantity: '1', estimatedUnitCost: '0' }]);
  const [notes, setNotes] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [receiptItemId, setReceiptItemId] = useState('');
  const [receiptQty, setReceiptQty] = useState('1');
  const [receiptCost, setReceiptCost] = useState('0');
  const [receiptDate, setReceiptDate] = useState('');
  const [receiptReference, setReceiptReference] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);

  const receivingOrders = orders.filter((order) => order.status === 'سفارش‌گذاری‌شده' || order.status === 'دریافت ناقص');
  const selectedOrder = receivingOrders.find((order) => order.id === selectedOrderId) ?? receivingOrders[0];
  const receivableLines = selectedOrder?.lines.filter((line) => line.receivedQuantity < line.quantity) ?? [];

  const createOrder = async () => {
    const supplier = vendors.find((party) => party.id === supplierPartyId);
    if (!supplier || !orderLines.length || orderLines.some((line) => !line.inventoryItemId)) {
      setError('تأمین‌کننده و حداقل یک قلم کالا را انتخاب کنید.'); return;
    }
    const seen = new Set<string>();
    const lines = [];
    for (const line of orderLines) {
      const qty = Number(line.quantity);
      const cost = Number(line.estimatedUnitCost);
      if (seen.has(line.inventoryItemId)) { setError('هر کالا باید فقط یک‌بار در سفارش درج شود.'); return; }
      seen.add(line.inventoryItemId);
      if (!Number.isSafeInteger(qty) || qty <= 0 || !Number.isSafeInteger(cost) || cost < 0) {
        setError('مقدار هر قلم باید عدد صحیح مثبت و بهای برآوردی عدد صحیح نامنفی باشد.'); return;
      }
      lines.push({ inventoryItemId: line.inventoryItemId, quantity: qty, estimatedUnitCost: cost });
    }
    if (creating) return;
    setCreating(true);
    try {
      const committed = await onCreate({
        orderNumber: orderNumber.trim() || `PO-${Date.now()}`,
        supplierPartyId,
        lines,
        notes,
      });
      if (committed === false) return;
      setError('');
      setOrderNumber('');
      setNotes('');
      setOrderLines([{ inventoryItemId: inventory[0]?.id ?? '', quantity: '1', estimatedUnitCost: '0' }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ثبت پایدار سفارش خرید ناموفق بود؛ اطلاعات فرم حفظ شد.');
    } finally {
      setCreating(false);
    }
  };

  const receive = async () => {
    const effectiveItemId = receiptItemId || receivableLines[0]?.inventoryItemId || '';
    if (!selectedOrder || !effectiveItemId || !receiptReference.trim()) {
      setError('سفارش، قلم کالا و شماره رسید را مشخص کنید.'); return;
    }
    const qty = Number(receiptQty);
    const cost = Number(receiptCost);
    if (!Number.isSafeInteger(qty) || qty <= 0 || !Number.isSafeInteger(cost) || cost < 0) {
      setError('مقدار و بهای واقعی رسید معتبر نیست.'); return;
    }
    setBusy(true);
    setError('');
    try {
      await onReceive({
        orderId: selectedOrder.id, inventoryItemId: effectiveItemId,
        quantity: qty, unitCost: cost,
        receivedDate: receiptDate.trim(), referenceDoc: receiptReference.trim(),
      });
      setReceiptReference('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ثبت رسید ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 p-3 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/70 dark:bg-dark-surface-container-lowest/70">
      <div>
        <h2 className="font-title text-sm font-bold">سفارش‌های خرید</h2>
        <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">ثبت سفارش، تأیید، سفارش‌گذاری و دریافت کالا با ثبت لایه FIFO؛ سفارش به‌تنهایی بدهی ایجاد نمی‌کند.</p>
      </div>

      {permissions.canEditInventory && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
          <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="شماره سفارش (اختیاری)" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
          <select value={supplierPartyId} onChange={(e) => setSupplierPartyId(e.target.value)} className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2">
            <option value="">انتخاب تأمین‌کننده</option>
            {vendors.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}
          </select>
          <div className="sm:col-span-2 lg:col-span-5 flex flex-col gap-2">
            {orderLines.map((line, index) => (
              <div key={index} className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto] gap-2">
                <select value={line.inventoryItemId} onChange={(e) => setOrderLines((prev) => prev.map((row, i) => i === index ? { ...row, inventoryItemId: e.target.value } : row))} className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2">
                  <option value="">انتخاب کالا</option>
                  {inventory.filter((item) => item.id === line.inventoryItemId || !orderLines.some((row, i) => i !== index && row.inventoryItemId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.name} — {item.warehouse}</option>)}
                </select>
                <input type="number" min="1" step="1" value={line.quantity} onChange={(e) => setOrderLines((prev) => prev.map((row, i) => i === index ? { ...row, quantity: e.target.value } : row))} placeholder="مقدار" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
                <input type="number" min="0" step="1" value={line.estimatedUnitCost} onChange={(e) => setOrderLines((prev) => prev.map((row, i) => i === index ? { ...row, estimatedUnitCost: e.target.value } : row))} placeholder="بهای واحد" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
                <button type="button" disabled={orderLines.length === 1} onClick={() => setOrderLines((prev) => prev.filter((_, i) => i !== index))} className="rounded-lg border border-light-outline-variant px-3 py-2 disabled:opacity-40">حذف</button>
              </div>
            ))}
            <button type="button" disabled={orderLines.length >= inventory.length} onClick={() => setOrderLines((prev) => [...prev, { inventoryItemId: inventory.find((item) => !prev.some((row) => row.inventoryItemId === item.id))?.id ?? '', quantity: '1', estimatedUnitCost: '0' }])} className="self-start rounded-lg border border-light-outline-variant px-3 py-2">افزودن قلم سفارش</button>
          </div>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="توضیحات" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2 sm:col-span-2" />
          <button type="button" onClick={createOrder} disabled={creating} className="rounded-lg bg-cyan-700 px-3 py-2 font-semibold text-white disabled:opacity-50">{creating ? "در حال ذخیره…" : "ایجاد پیش‌نویس سفارش"}</button>
        </div>
      )}

      {orders.length === 0 ? (
        <p className="text-xs text-light-on-surface-variant">هنوز سفارش خریدی ثبت نشده است.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
          {orders.slice().sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map((order) => (
            <article key={order.id} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs">{order.orderNumber} · {order.supplierName}</strong>
                <span className="text-[10px] rounded-full bg-light-surface-container dark:bg-dark-surface-container px-2 py-1">{order.status}</span>
              </div>
              <div className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">{order.lines.length} قلم · جمع برآوردی: {order.estimatedTotal.toLocaleString('fa-IR')}</div>
              {order.lines.map((line) => (
                <div key={line.inventoryItemId} className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {line.productName} · {line.warehouse} · سفارش {line.quantity} / دریافت {line.receivedQuantity}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {order.status === 'پیش‌نویس' && permissions.canEditInventory && <button type="button" onClick={async () => await onApprove(order.id)} className="rounded-lg border border-light-outline-variant px-2 py-1 text-[11px]">تأیید سفارش</button>}
                {order.status === 'تأییدشده' && permissions.canEditInventory && (
                  <div className="flex flex-wrap gap-1">
                    <input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} placeholder="تاریخ تحویل YYYY/MM/DD" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-1 text-[10px]" />
                    <button type="button" onClick={async () => await onOrder(order.id, expectedDate)} className="rounded-lg border border-light-outline-variant px-2 py-1 text-[11px]">ثبت سفارش نزد فروشنده</button>
                  </div>
                )}
                {(order.status === 'سفارش‌گذاری‌شده' || order.status === 'دریافت ناقص') && (
                  <button type="button" onClick={() => { setSelectedOrderId(order.id); setReceiptItemId(''); }} className="rounded-lg border border-light-outline-variant px-2 py-1 text-[11px]">انتخاب برای دریافت</button>
                )}
                {['پیش‌نویس', 'تأییدشده', 'سفارش‌گذاری‌شده'].includes(order.status) && order.lines.every((line) => line.receivedQuantity === 0) && permissions.canEditInventory && (
                  <button type="button" onClick={async () => await onCancel(order.id)} className="rounded-lg border border-rose-300 px-2 py-1 text-[11px] text-rose-700">لغو سفارش</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedOrder && permissions.canEditInventory && (
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2 border-t border-light-outline-variant pt-3 text-xs">
          <select value={selectedOrder.id} onChange={(e) => { setSelectedOrderId(e.target.value); setReceiptItemId(''); }} className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2">
            {receivingOrders.map((order) => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
          </select>
          <select value={receiptItemId || receivableLines[0]?.inventoryItemId || ''} onChange={(e) => setReceiptItemId(e.target.value)} className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2">
            {receivableLines.map((line) => <option key={line.inventoryItemId} value={line.inventoryItemId}>{line.productName} · مانده {line.quantity - line.receivedQuantity}</option>)}
          </select>
          <input type="number" min="1" step="1" value={receiptQty} onChange={(e) => setReceiptQty(e.target.value)} placeholder="مقدار دریافت" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
          <input type="number" min="0" step="1" value={receiptCost} onChange={(e) => setReceiptCost(e.target.value)} placeholder="بهای واقعی واحد" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
          <input type="date" value={receiptDate} onChange={(e) => setReceiptDate(e.target.value)} placeholder="تاریخ دریافت" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
          <input value={receiptReference} onChange={(e) => setReceiptReference(e.target.value)} placeholder="شماره رسید انبار" className="min-w-0 rounded-lg border border-light-outline-variant bg-transparent px-2 py-2" />
          <button type="button" disabled={busy || !receivableLines.length} onClick={receive} className="rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white disabled:opacity-50 sm:col-span-3 lg:col-span-2">
            {busy ? 'در حال ثبت…' : 'ثبت دریافت و ورود FIFO'}
          </button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
    </section>
  );
};
