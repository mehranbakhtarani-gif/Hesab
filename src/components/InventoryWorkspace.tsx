import React, { useEffect, useMemo, useState } from 'react';
import { formatMillionsLtr, formatRial, parseNumericInput, toPersianDigits } from '../data/accountingData';
import { FifoBatch } from '../types';
import { buildInventoryReorderSuggestions, ReorderCoverage } from '../data/inventoryReorder';
import { buildPurchaseOrderDraft, PurchaseOrderDraft } from '../data/purchaseOrders';
import type { SupplierInvoiceAccountMapping, SupplierInvoiceInput, SupplierInvoiceRecord } from '../data/supplierInvoices';

interface InventoryWorkspaceProps {
  batches: FifoBatch[];
  onDispatchFifo: (sku: string, qty: number) => void;
  onAddBatch: (batch: Omit<FifoBatch, 'id'>) => void;
  purchaseOrders: PurchaseOrderDraft[];
  onCreatePurchaseOrder: (draft: PurchaseOrderDraft) => void;
  canApprovePurchaseOrders: boolean;
  onApprovePurchaseOrder: (purchaseOrderId: string) => void;
  onMarkPurchaseOrderOrdered: (input: { purchaseOrderId: string; supplierName: string; supplierOrderReference: string; expectedDeliveryDate?: string }) => void;
  onReceivePurchaseOrderLine: (input: { purchaseOrderId: string; sku: string; quantity: number; actualUnitCost: number }) => void;
  onCreateSupplierInvoice: (input: SupplierInvoiceInput, mapping: SupplierInvoiceAccountMapping) => void;
  supplierInvoices: SupplierInvoiceRecord[];
  supplierInvoiceAccountMapping: SupplierInvoiceAccountMapping;
  canCreateSupplierInvoice: boolean;
  triggerLoad: (cb?: () => void) => void;
  highlightedId?: string;
  initialCategory?: 'all' | 'raw' | 'finished' | 'customs';
}

export const InventoryWorkspace: React.FC<InventoryWorkspaceProps> = ({
  batches,
  onDispatchFifo,
  onAddBatch,
  purchaseOrders,
  onCreatePurchaseOrder,
  canApprovePurchaseOrders,
  onApprovePurchaseOrder,
  onMarkPurchaseOrderOrdered,
  onReceivePurchaseOrderLine,
  onCreateSupplierInvoice,
  supplierInvoices,
  supplierInvoiceAccountMapping,
  canCreateSupplierInvoice,
  triggerLoad,
  highlightedId,
  initialCategory = 'all',
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'raw' | 'finished' | 'customs'>(
    initialCategory
  );
  const [reorderCoverage, setReorderCoverage] = useState<ReorderCoverage>('2x');
  const [reorderPointInput, setReorderPointInput] = useState('100');
  const reorderPoint = Number(reorderPointInput);
  const validReorderPoint = Number.isSafeInteger(reorderPoint) && reorderPoint > 0;

  useEffect(() => {
    setCategoryFilter(initialCategory);
  }, [initialCategory]);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [selectedSku, setSelectedSku] = useState<string>(batches[0]?.sku ?? 'SKU-RM-104');
  const [dispatchQtyInput, setDispatchQtyInput] = useState<string>('150');
  const [dispatchError, setDispatchError] = useState<string>('');
  const [lastDispatchSummary, setLastDispatchSummary] = useState<string | null>(null);
  const [supplierInputs, setSupplierInputs] = useState<Record<string, { name: string; reference: string; expectedDate: string }>>({});
  const [receiptInputs, setReceiptInputs] = useState<Record<string, { quantity: string; unitCost: string }>>({});
  const [supplierInvoiceInputs, setSupplierInvoiceInputs] = useState<Record<string, { reference: string; invoiceDate: string; dueDate: string; sku: string; quantity: string; unitPrice: string; inventoryCode: string; inventoryTitle: string; apCode: string; apTitle: string; varianceCode: string; varianceTitle: string; bankCode: string; bankTitle: string }>>({});



  // New batch receipt form state
  const [newSku, setNewSku] = useState('SKU-RM-104');
  const [newName, setNewName] = useState('گرانول پلی‌اتیلن گرید صنعتی (ورودی جدید)');
  const [newCategory, setNewCategory] = useState<'raw' | 'finished' | 'customs'>('raw');
  const [newQty, setNewQty] = useState('250');
  const [newUnitCost, setNewUnitCost] = useState('940000');
  const [newZone, setNewZone] = useState('سالن A · قفسه ۵');

  const reorderSuggestions = useMemo(
    () => validReorderPoint ? buildInventoryReorderSuggestions(batches, reorderCoverage, reorderPoint) : [],
    [batches, reorderCoverage, reorderPoint, validReorderPoint],
  );

  const visibleBatches = useMemo(
    () =>
      categoryFilter === 'all'
        ? batches
        : batches.filter((b) => b.category === categoryFilter),
    [batches, categoryFilter]
  );

  const totalInventoryValue = useMemo(
    () => batches.reduce((sum, b) => sum + b.qtyRemaining * b.unitCost, 0),
    [batches]
  );

  const totalUnitsReady = useMemo(
    () =>
      batches
        .filter((b) => b.status !== 'in_customs')
        .reduce((sum, b) => sum + b.qtyRemaining, 0),
    [batches]
  );

  const reorderCount = useMemo(
    () => batches.filter((b) => b.status === 'reorder' || (b.qtyRemaining > 0 && b.qtyRemaining < 100)).length,
    [batches]
  );

  const skuOptions = useMemo(() => {
    const map = new Map<string, { sku: string; name: string; availableQty: number }>();
    batches.forEach((b) => {
      if (b.qtyRemaining <= 0) return;
      const existing = map.get(b.sku);
      if (existing) {
        existing.availableQty += b.qtyRemaining;
      } else {
        map.set(b.sku, { sku: b.sku, name: b.name, availableQty: b.qtyRemaining });
      }
    });
    return Array.from(map.values());
  }, [batches]);

  const fifoPreview = useMemo(() => {
    const qty = Math.max(0, Math.floor(parseNumericInput(dispatchQtyInput)));
    const matching = batches.filter((b) => b.sku === selectedSku && b.qtyRemaining > 0);
    let remaining = qty;
    let totalCost = 0;
    const layers: { id: string; date: string; take: number; unitCost: number }[] = [];
    for (const layer of matching) {
      if (remaining <= 0) break;
      const take = Math.min(layer.qtyRemaining, remaining);
      layers.push({ id: layer.id, date: layer.receivedDate, take, unitCost: layer.unitCost });
      totalCost += take * layer.unitCost;
      remaining -= take;
    }
    return { qty, remainingShortfall: remaining, totalCost, layers };
  }, [batches, selectedSku, dispatchQtyInput]);

  const handleConfirmDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (fifoPreview.qty <= 0) {
      setDispatchError('تعداد حواله خروج باید بزرگ‌تر از صفر باشد.');
      return;
    }
    if (fifoPreview.remainingShortfall > 0) {
      setDispatchError('موجودی لایه‌های فعال برای این کد کالا کافی نیست.');
      return;
    }
    const costLabel = formatRial(fifoPreview.totalCost);
    const qtyLabel = toPersianDigits(fifoPreview.qty);
    const skuLabel = selectedSku;
    setDispatchError('');
    setDispatchModalOpen(false);
    triggerLoad(() => {
      onDispatchFifo(skuLabel, fifoPreview.qty);
      setLastDispatchSummary(
        `حواله خروج ${qtyLabel} واحد از ${skuLabel} به ارزش ${costLabel} ریال (FIFO) ثبت و سند بهای تمام‌شده صادر شد.`
      );
    });
  };

  const handleAddBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.floor(parseNumericInput(newQty)));
    const cost = Math.max(1000, Math.floor(parseNumericInput(newUnitCost)));
    setReceiptModalOpen(false);
    triggerLoad(() => {
      onAddBatch({
        sku: newSku.trim() || 'SKU-RM-105',
        name: newName.trim() || 'کالای ورودی انبار مرکزی',
        category: newCategory,
        receivedDate: '۱۴۰۴/۰۹/۲۹',
        qtyRemaining: qty,
        unitCost: cost,
        zone: newZone.trim() || 'سالن A',
        status: newCategory === 'customs' ? 'in_customs' : 'available',
      });
    });
  };

  // Warehouse zone proportions based on current inventory values
  const zoneShare = useMemo(() => {
    const rawVal = batches.filter((b) => b.category === 'raw').reduce((s, b) => s + b.qtyRemaining * b.unitCost, 0);
    const finVal = batches.filter((b) => b.category === 'finished').reduce((s, b) => s + b.qtyRemaining * b.unitCost, 0);
    const cusVal = batches.filter((b) => b.category === 'customs').reduce((s, b) => s + b.qtyRemaining * b.unitCost, 0);
    const total = Math.max(1, rawVal + finVal + cusVal);
    return {
      rawPct: Math.round((rawVal / total) * 100),
      finPct: Math.round((finVal / total) * 100),
      cusPct: Math.max(0, 100 - Math.round((rawVal / total) * 100) - Math.round((finVal / total) * 100)),
    };
  }, [batches]);

  return (
    <>
      <div className="flex flex-col gap-gutter-md flex-1">
        {/* Mobile Summary Card */}
        <article className="lg:hidden bento-reveal bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md shadow-sm flex flex-col gap-gutter-sm glass-bento">
          <div className="flex items-center justify-between gap-gutter-xs">
            <h1 className="font-title text-title-md text-on-surface">انبار و بهای تمام‌شده FIFO</h1>
            <button
              type="button"
              onClick={() => {
                setDispatchError('');
                setDispatchModalOpen(true);
              }}
              className="px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm cursor-pointer"
            >
              حواله خروج FIFO
            </button>
          </div>
          <div className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-on-surface">ارزش موجودی (FIFO)</span>
              <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
                {formatMillionsLtr(totalInventoryValue)}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="font-label text-label-sm text-on-surface">اقلام آماده ارسال</span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {toPersianDigits(totalUnitsReady)} واحد
              </span>
            </div>
          </div>
        </article>

        {/* Desktop Top KPI Strip */}
        <section className="hidden lg:grid grid-cols-3 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">ارزش کل موجودی انبار (FIFO)</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-positive-text tabular-nums" dir="ltr">
                  {formatMillionsLtr(totalInventoryValue)}
                </span>
                <span className="font-label text-label-sm text-on-surface">ریال</span>
              </div>
              <span className="font-label text-label-sm text-on-surface-variant">
                سرفصل GL-10800 · منطبق با استاندارد حسابداری ۸
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-positive-text">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                inventory_2
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">اقلام آماده ارسال و تولید</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-tertiary tabular-nums">
                  {toPersianDigits(totalUnitsReady)}
                </span>
                <span className="font-label text-label-sm text-on-surface">واحد فعال</span>
              </div>
              <span className="font-label text-label-sm text-on-surface-variant">
                {toPersianDigits(batches.filter((b) => b.qtyRemaining > 0).length)} لایه قیمت باز در کاردکس
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-tertiary">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                pallet
              </span>
            </span>
          </article>

          <article className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-lg shadow-sm flex items-center justify-between gap-gutter-md glass-bento">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-on-surface">نقطه سفارش بحرانی و گمرک</span>
              <div className="flex items-baseline gap-gutter-xs">
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {toPersianDigits(reorderCount)}
                </span>
                <span className="font-label text-label-sm text-on-surface">ردیف نیازمند تامین</span>
              </div>
              <span className="font-label text-label-sm text-warning">
                ۱ محموله در حال ترخیص گمرکی
              </span>
            </div>
            <span className="w-11 h-11 rounded-md bg-surface-container-lowest/90 border border-outline-variant flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                local_shipping
              </span>
            </span>
          </article>
        </section>

        {lastDispatchSummary && (
          <div className="rounded-md bg-success-container/90 border border-success/30 px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-body-sm text-on-success-container">
              {lastDispatchSummary}
            </span>
            <button
              type="button"
              onClick={() => setLastDispatchSummary(null)}
              aria-label="بستن اعلان"
              className="text-on-success-container cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        <section className="bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-on-surface">برنامه هوشمند تأمین موجودی</h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-1">
                تجمیع لایه‌های FIFO بر اساس کد کالا؛ محموله‌های گمرکی تا زمان ترخیص از موجودی قابل سفارش کسر نمی‌شوند.
              </p>
            </div>
            <label className="flex items-center gap-gutter-xs font-label text-label-sm text-on-surface">
              نقطه سفارش پایه
              <input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={reorderPointInput}
                onChange={(event) => setReorderPointInput(event.target.value)}
                aria-label="نقطه سفارش پایه به واحد کالا"
                className="w-24 rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-sm py-1 text-on-surface"
              />
            </label>
            <label className="flex items-center gap-gutter-xs font-label text-label-sm text-on-surface">
              پوشش هدف
              <select
                value={reorderCoverage}
                onChange={(event) => setReorderCoverage(event.target.value as ReorderCoverage)}
                className="rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-sm py-1 text-on-surface"
              >
                <option value="1.5x">۱٫۵ برابر نقطه سفارش</option>
                <option value="2x">۲ برابر نقطه سفارش</option>
                <option value="3x">۳ برابر نقطه سفارش</option>
              </select>
            </label>
          </header>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="font-label text-label-sm text-on-surface">اقلام نیازمند تأمین: {toPersianDigits(reorderSuggestions.length)}</span>
            <span className="font-label text-label-sm text-on-surface-variant">مبنای محاسبه: {validReorderPoint ? toPersianDigits(reorderPoint) : '—'} واحد × ضریب پوشش</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-xs text-on-surface-variant">این مرحله فقط پیش‌نویس قابل بازبینی می‌سازد؛ سفارش برای تأمین‌کننده ارسال یا قطعی نمی‌شود.</p>
            <button
              type="button"
              disabled={!validReorderPoint || reorderSuggestions.length === 0}
              onClick={() => {
                const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                  ? `PO-${crypto.randomUUID()}` : `PO-${Date.now()}`;
                try {
                  onCreatePurchaseOrder(buildPurchaseOrderDraft(reorderSuggestions, reorderCoverage, reorderPoint, id));
                } catch (error) {
                  setLastDispatchSummary(error instanceof Error ? error.message : 'ایجاد پیش‌نویس سفارش ناموفق بود.');
                }
              }}
              className="px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              ایجاد پیش‌نویس سفارش خرید
            </button>
          </div>
          {purchaseOrders.length > 0 && (
            <div className="rounded-md border border-outline-variant p-gutter-sm flex flex-col gap-gutter-xs">
              <h3 className="font-label text-label-md text-on-surface">پیش‌نویس‌های سفارش خرید</h3>
              {purchaseOrders.map((order) => (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-gutter-sm text-body-sm border-b border-outline-variant last:border-0 py-gutter-xs">
                  <div className="flex flex-col gap-1">
                    <span className="font-label text-on-surface">{order.id} · {toPersianDigits(order.lines.length)} قلم</span>
                    <span className="text-on-surface-variant">{formatRial(Math.round(order.estimatedTotal))} ریال · {order.status === 'approved' ? 'تأییدشده' : order.status === 'draft' ? 'پیش‌نویس' : order.status}</span>
                    {order.approvedAt && <span className="text-on-surface-variant text-xs">تأیید مدیر: {new Date(order.approvedAt).toLocaleString('fa-IR')}</span>}
                  </div>
                  {order.status === 'draft' && (
                    <button
                      type="button"
                      disabled={!canApprovePurchaseOrders}
                      title={canApprovePurchaseOrders ? 'تأیید مدیریتی سفارش' : 'فقط مدیر مالی می‌تواند سفارش را تأیید کند'}
                      onClick={() => onApprovePurchaseOrder(order.id)}
                      className="px-gutter-sm py-1 rounded-md border border-outline text-on-surface font-label text-label-sm disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      تأیید مدیر
                    </button>
                  )}
                  {order.status === 'approved' && (
                    <form
                      className="w-full flex flex-wrap items-end gap-gutter-sm mt-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const input = supplierInputs[order.id] ?? { name: '', reference: '', expectedDate: '' };
                        onMarkPurchaseOrderOrdered({
                          purchaseOrderId: order.id,
                          supplierName: input.name,
                          supplierOrderReference: input.reference,
                          ...(input.expectedDate ? { expectedDeliveryDate: input.expectedDate } : {}),
                        });
                      }}
                    >
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                        تأمین‌کننده
                        <input required value={supplierInputs[order.id]?.name ?? ''} onChange={(event) => setSupplierInputs((previous) => ({ ...previous, [order.id]: { ...(previous[order.id] ?? { name: '', reference: '', expectedDate: '' }), name: event.target.value } }))} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                        شماره سفارش تأمین‌کننده
                        <input required value={supplierInputs[order.id]?.reference ?? ''} onChange={(event) => setSupplierInputs((previous) => ({ ...previous, [order.id]: { ...(previous[order.id] ?? { name: '', reference: '', expectedDate: '' }), reference: event.target.value } }))} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                        تاریخ مورد انتظار تحویل
                        <input type="date" value={supplierInputs[order.id]?.expectedDate ?? ''} onChange={(event) => setSupplierInputs((previous) => ({ ...previous, [order.id]: { ...(previous[order.id] ?? { name: '', reference: '', expectedDate: '' }), expectedDate: event.target.value } }))} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                      </label>
                      <button type="submit" disabled={!canApprovePurchaseOrders} className="px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-40">ثبت سفارش‌گذاری</button>
                    </form>
                  )}
                  {(order.status === 'ordered' || order.status === 'partially_received') && (
                    <div className="w-full mt-2 flex flex-col gap-2">
                      {order.lines.filter((line) => (line.receivedQuantity ?? 0) < line.quantity).map((line) => {
                        const receiptKey = `${order.id}:${line.sku}`;
                        const input = receiptInputs[receiptKey] ?? { quantity: '', unitCost: String(line.estimatedUnitCost) };
                        const remaining = line.quantity - (line.receivedQuantity ?? 0);
                        return (
                          <form
                            key={receiptKey}
                            className="flex flex-wrap items-end gap-gutter-sm border-t border-outline-variant pt-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              onReceivePurchaseOrderLine({
                                purchaseOrderId: order.id,
                                sku: line.sku,
                                quantity: Number(input.quantity),
                                actualUnitCost: Number(input.unitCost),
                              });
                            }}
                          >
                            <div className="text-xs text-on-surface-variant w-full">{line.sku} · مانده سفارش: {toPersianDigits(remaining)} واحد · دریافتی: {toPersianDigits(line.receivedQuantity ?? 0)}</div>
                            <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                              مقدار دریافتی
                              <input required type="number" min="1" max={remaining} step="1" value={input.quantity} onChange={(event) => setReceiptInputs((previous) => ({ ...previous, [receiptKey]: { ...input, quantity: event.target.value } }))} className="w-28 rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs text-on-surface-variant">
                              بهای واقعی واحد (ریال)
                              <input required type="number" min="0" step="1" value={input.unitCost} onChange={(event) => setReceiptInputs((previous) => ({ ...previous, [receiptKey]: { ...input, unitCost: event.target.value } }))} className="w-36 rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" />
                            </label>
                            <button type="submit" disabled={!Number.isSafeInteger(Number(input.quantity)) || Number(input.quantity) <= 0 || Number(input.quantity) > remaining || !Number.isFinite(Number(input.unitCost)) || Number(input.unitCost) < 0} className="px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-40">ثبت رسید FIFO</button>
                          </form>
                        );
                      })}
                    </div>
                  )}
                  {(order.status === 'partially_received' || order.status === 'received') && (
                    <div className="w-full mt-3 rounded-md border border-outline-variant p-3 flex flex-col gap-2">
                      <h4 className="font-label text-label-sm text-on-surface">ثبت فاکتور تأمین‌کننده و تطبیق بهای خرید</h4>
                      {(() => {
                        const state = supplierInvoiceInputs[order.id] ?? {
                          reference: '', invoiceDate: '', dueDate: '', sku: order.lines.find((line) => (line.receivedQuantity ?? 0) > 0)?.sku ?? '',
                          quantity: '', unitPrice: '', inventoryCode: supplierInvoiceAccountMapping.inventory.code, inventoryTitle: supplierInvoiceAccountMapping.inventory.title,
                          apCode: supplierInvoiceAccountMapping.accountsPayable.code, apTitle: supplierInvoiceAccountMapping.accountsPayable.title,
                          varianceCode: supplierInvoiceAccountMapping.purchasePriceVariance.code, varianceTitle: supplierInvoiceAccountMapping.purchasePriceVariance.title,
                          bankCode: supplierInvoiceAccountMapping.bank.code, bankTitle: supplierInvoiceAccountMapping.bank.title,
                        };
                        const update = (patch: Partial<typeof state>) => setSupplierInvoiceInputs((previous) => ({
                          ...previous, [order.id]: { ...(previous[order.id] ?? state), ...patch },
                        }));
                        const line = order.lines.find((item) => item.sku === state.sku);
                        const received = line?.receivedQuantity ?? 0;
                        const billed = supplierInvoices.filter((invoice) => invoice.purchaseOrderId === order.id)
                          .flatMap((invoice) => invoice.lines).filter((item) => item.sku === state.sku)
                          .reduce((sum, item) => sum + item.quantity, 0);
                        const availableToBill = Math.max(0, received - billed);
                        const quantity = Number(state.quantity);
                        const unitPrice = Number(state.unitPrice);
                        const valid = canCreateSupplierInvoice && Boolean(state.reference.trim() && state.invoiceDate && state.dueDate && line &&
                          Number.isSafeInteger(quantity) && quantity > 0 && quantity <= availableToBill &&
                          Number.isSafeInteger(unitPrice) && unitPrice >= 0 &&
                          state.inventoryCode.trim() && state.inventoryTitle.trim() &&
                          state.apCode.trim() && state.apTitle.trim() &&
                          state.varianceCode.trim() && state.varianceTitle.trim() && state.bankCode.trim() && state.bankTitle.trim() &&
                          new Set([state.inventoryCode.trim(), state.apCode.trim(), state.varianceCode.trim(), state.bankCode.trim()]).size === 4);
                        return (
                          <form className="flex flex-col gap-2" onSubmit={(event) => {
                            event.preventDefault();
                            if (!valid) return;
                            const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `SI-${Date.now()}`;
                            onCreateSupplierInvoice({
                              id, supplierInvoiceReference: state.reference.trim(), invoiceDate: state.invoiceDate, dueDate: state.dueDate,
                              supplierName: order.supplierName ?? '', purchaseOrderId: order.id,
                              lines: [{ sku: state.sku, quantity, unitPrice }],
                            }, {
                              inventory: { code: state.inventoryCode.trim(), title: state.inventoryTitle.trim() },
                              accountsPayable: { code: state.apCode.trim(), title: state.apTitle.trim() },
                              purchasePriceVariance: { code: state.varianceCode.trim(), title: state.varianceTitle.trim() },
                              bank: { code: state.bankCode.trim(), title: state.bankTitle.trim() },
                            });
                          }}>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">شماره فاکتور<input required value={state.reference} onChange={(event) => update({ reference: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">کالا<select value={state.sku} onChange={(event) => update({ sku: event.target.value, quantity: '' })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface">{order.lines.filter((item) => (item.receivedQuantity ?? 0) > 0).map((item) => <option key={item.sku} value={item.sku}>{item.sku} · {item.name}</option>)}</select></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">تاریخ فاکتور<input required type="date" value={state.invoiceDate} onChange={(event) => update({ invoiceDate: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">سررسید پرداخت<input required type="date" value={state.dueDate} onChange={(event) => update({ dueDate: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">مقدار فاکتور<input required type="number" min="1" max={availableToBill} step="1" value={state.quantity} onChange={(event) => update({ quantity: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /><span>مقدار دریافت‌شده فاکتورنشده: {toPersianDigits(availableToBill)}</span></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">قیمت واحد فاکتور (ریال)<input required type="number" min="0" step="1" value={state.unitPrice} onChange={(event) => update({ unitPrice: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                            </div>
                            <p className="text-xs text-on-surface-variant">کدینگ حساب‌ها را مطابق دفتر کل خود وارد کنید؛ کد پیش‌فرضی اعمال نمی‌شود.</p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">کد حساب موجودی<input required value={state.inventoryCode} onChange={(event) => update({ inventoryCode: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /><input required aria-label="عنوان حساب موجودی" placeholder="عنوان حساب موجودی" value={state.inventoryTitle} onChange={(event) => update({ inventoryTitle: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">کد حساب پرداختنی<input required value={state.apCode} onChange={(event) => update({ apCode: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /><input required aria-label="عنوان حساب پرداختنی" placeholder="عنوان حساب پرداختنی" value={state.apTitle} onChange={(event) => update({ apTitle: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">کد مغایرت بهای خرید<input required value={state.varianceCode} onChange={(event) => update({ varianceCode: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /><input required aria-label="عنوان حساب مغایرت بهای خرید" placeholder="عنوان حساب مغایرت" value={state.varianceTitle} onChange={(event) => update({ varianceTitle: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                              <label className="flex flex-col gap-1 text-xs text-on-surface-variant">کد حساب بانک<input required value={state.bankCode} onChange={(event) => update({ bankCode: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /><input required aria-label="عنوان حساب بانک" placeholder="عنوان حساب بانک" value={state.bankTitle} onChange={(event) => update({ bankTitle: event.target.value })} className="rounded border border-outline-variant bg-surface px-2 py-1 text-on-surface" /></label>
                            </div>
                            <button type="submit" disabled={!valid} className="self-start px-gutter-sm py-1 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-40">ثبت فاکتور و ایجاد سند پیش‌نویس</button>
                            {!canCreateSupplierInvoice && <p className="text-xs text-error">نقش فعلی مجوز ثبت فاکتور ندارد.</p>}
                          </form>
                        );
                      })()}
                    </div>
                  )}
                  {order.status === 'ordered' && (
                    <div className="w-full text-xs text-on-surface-variant mt-1">
                      تأمین‌کننده: {order.supplierName} · شماره سفارش: {order.supplierOrderReference}
                      {order.expectedDeliveryDate ? ` · تحویل مورد انتظار: ${order.expectedDeliveryDate}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {!validReorderPoint ? (
            <p role="alert" className="font-body text-body-sm text-error">نقطه سفارش باید عدد صحیح مثبت باشد.</p>
          ) : reorderSuggestions.length === 0 ? (
            <p className="font-body text-body-sm text-on-surface-variant">با سیاست پوشش انتخاب‌شده، قلمی نیازمند سفارش مجدد نیست.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-outline-variant">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant">
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">کد / کالا</th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">موجودی قابل استفاده</th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">مقدار پیشنهادی</th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">میانگین بهای لایه‌ها</th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">برآورد هزینه (ریال)</th>
                    <th className="px-gutter-sm py-gutter-sm font-label text-label-sm text-on-surface-variant">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {reorderSuggestions.map((row) => (
                    <tr key={row.sku}>
                      <td className="px-gutter-sm py-gutter-sm">
                        <div className="font-label text-label-sm text-on-surface">{row.sku}</div>
                        <div className="font-body text-body-xs text-on-surface-variant">{row.name}</div>
                      </td>
                      <td className="px-gutter-sm py-gutter-sm font-body text-body-sm tabular-nums">{toPersianDigits(row.availableQty)}</td>
                      <td className="px-gutter-sm py-gutter-sm font-label text-label-sm text-primary tabular-nums">{toPersianDigits(row.recommendedQty)}</td>
                      <td className="px-gutter-sm py-gutter-sm font-body text-body-sm tabular-nums">{formatRial(Math.round(row.weightedUnitCost))}</td>
                      <td className="px-gutter-sm py-gutter-sm font-body text-body-sm tabular-nums">{formatRial(Math.round(row.estimatedCost))}</td>
                      <td className="px-gutter-sm py-gutter-sm">
                        <span className={row.urgency === 'out_of_stock' ? 'text-error font-label text-label-sm' : 'text-warning font-label text-label-sm'}>
                          {row.urgency === 'out_of_stock' ? 'اتمام موجودی' : 'نیاز به سفارش'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Main 12-Col Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md flex-1 items-stretch">
          {/* FIFO Batch Registry (8 cols) */}
          <section className="lg:col-span-8 flex flex-col">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col gap-gutter-md glass-bento">
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-title text-title-md text-on-surface">
                  کاردکس و لایه‌های قیمتی انبار FIFO
                </h2>
                <div className="flex items-center gap-gutter-xs flex-wrap">
                  {[
                    { id: 'all', label: 'همه' },
                    { id: 'raw', label: 'مواد اولیه' },
                    { id: 'finished', label: 'کالای ساخته شده' },
                    { id: 'customs', label: 'اقلام گمرکی' },
                  ].map((tab) => {
                    const active = categoryFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() =>
                          triggerLoad(() => setCategoryFilter(tab.id as typeof categoryFilter))
                        }
                        className={`px-gutter-sm lg:px-gutter-md py-1 rounded-full cursor-pointer transition-colors ${
                          active
                            ? 'bg-primary text-on-primary shadow-sm'
                            : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span className="font-label text-label-sm">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </header>

              {/* Desktop FIFO Table */}
              <div className="hidden lg:block bg-surface-container-lowest/95 rounded-md border border-outline-variant overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container-low">
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">کد کالا</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">شرح و محل نگهداری</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm">
                        <span className="font-label text-label-sm text-on-surface-variant">تاریخ ورود</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">مانده (واحد)</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">بهای واحد (ریال)</span>
                      </th>
                      <th scope="col" className="px-gutter-md py-gutter-sm text-end">
                        <span className="font-label text-label-sm text-on-surface-variant">وضعیت</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {visibleBatches.map((batch) => (
                      <tr
                        key={batch.id}
                        className={`transition-colors ${
                          highlightedId === batch.id
                            ? 'bg-primary/10'
                            : 'hover:bg-surface-container-low'
                        }`}
                      >
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                            {batch.sku}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <div className="flex flex-col">
                            <span className="font-body text-body-sm text-on-surface">{batch.name}</span>
                            <span className="font-label text-label-sm text-on-surface-variant">
                              {batch.zone}
                            </span>
                          </div>
                        </td>
                        <td className="px-gutter-md py-gutter-sm">
                          <span className="font-body text-body-sm text-on-surface tabular-nums">
                            {batch.receivedDate}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-title text-title-sm text-on-surface tabular-nums">
                            {toPersianDigits(batch.qtyRemaining)}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          <span className="font-body text-body-sm text-on-surface tabular-nums">
                            {formatRial(batch.unitCost)}
                          </span>
                        </td>
                        <td className="px-gutter-md py-gutter-sm text-end">
                          {batch.qtyRemaining === 0 ? (
                            <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-surface-container text-on-surface-variant">
                              <span className="font-label text-label-sm">مصرف‌شده</span>
                            </span>
                          ) : batch.status === 'available' ? (
                            <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-success-container text-on-success-container">
                              <span className="font-label text-label-sm">آماده مصرف</span>
                            </span>
                          ) : batch.status === 'reorder' ? (
                            <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-warning-container text-on-warning-container">
                              <span className="font-label text-label-sm">نقطه سفارش</span>
                            </span>
                          ) : (
                            <span className="inline-flex px-gutter-sm py-0.5 rounded-sm bg-tertiary-container text-on-tertiary-container">
                              <span className="font-label text-label-sm">در گمرک</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Batch Cards */}
              <div className="lg:hidden flex flex-col gap-gutter-xs">
                {visibleBatches.map((batch) => (
                  <div
                    key={batch.id}
                    className="rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-sm flex items-center justify-between gap-gutter-sm glass-bento-inner"
                  >
                    <div className="flex flex-col">
                      <span className="font-title text-title-sm text-on-surface">{batch.name}</span>
                      <span className="font-mono text-mono-sm text-on-surface-variant" dir="ltr">
                        {batch.sku} · {batch.receivedDate}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <span className="font-title text-title-sm text-on-surface tabular-nums">
                        {toPersianDigits(batch.qtyRemaining)} واحد
                      </span>
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {formatRial(batch.unitCost)} ریال
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          {/* Warehouse Zones & FIFO Dispatch Controls (4 cols) */}
          <section className="lg:col-span-4 flex flex-col">
            <article className="flex-1 bg-surface-container-lowest/40 border border-outline-variant rounded-lg p-gutter-md lg:p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md glass-bento">
              <header className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">توزیع سالن‌های انبار مرکزی</h2>
                <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  warehouse
                </span>
              </header>

              <div className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-on-surface">سالن A · مواد اولیه</span>
                    <span className="font-label text-label-sm text-on-surface tabular-nums">
                      {toPersianDigits(zoneShare.rawPct)}٪
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary progress-fill"
                      style={{ width: `${zoneShare.rawPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-on-surface">سالن B · کالای ساخته شده</span>
                    <span className="font-label text-label-sm text-on-surface tabular-nums">
                      {toPersianDigits(zoneShare.finPct)}٪
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className="h-full rounded-full bg-tertiary progress-fill"
                      style={{ width: `${zoneShare.finPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-sm text-on-surface">بخش گمرک و بندر</span>
                    <span className="font-label text-label-sm text-on-surface tabular-nums">
                      {toPersianDigits(zoneShare.cusPct)}٪
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className="h-full rounded-full bg-warning progress-fill"
                      style={{ width: `${zoneShare.cusPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                <div className="rounded-md bg-surface-container-lowest/90 border border-outline-variant p-gutter-md flex items-center justify-between gap-2 glass-bento-inner">
                  <div className="flex flex-col">
                    <span className="font-title text-title-sm text-on-surface">خروج کالا به روش FIFO</span>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      کسر خودکار از قدیمی‌ترین لایه قیمت
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDispatchError('');
                      setDispatchModalOpen(true);
                    }}
                    className="px-gutter-md py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm cursor-pointer shrink-0"
                  >
                    حواله خروج
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setReceiptModalOpen(true)}
                  className="w-full py-2 rounded-md bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-container cursor-pointer transition-colors"
                >
                  + ثبت رسید ورود لایه جدید انبار
                </button>
              </div>
            </article>
          </section>
        </div>
      </div>

      {/* FIFO Stock Issue Modal */}
      {dispatchModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ثبت حواله خروج FIFO"
          className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDispatchModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">ثبت حواله خروج کالا (FIFO)</h3>
              <button
                type="button"
                onClick={() => setDispatchModalOpen(false)}
                aria-label="بستن"
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleConfirmDispatch} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">انتخاب کالا (SKU)</span>
                <select
                  value={selectedSku}
                  onChange={(e) => {
                    setSelectedSku(e.target.value);
                    setDispatchError('');
                  }}
                  className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                >
                  {skuOptions.map((opt) => (
                    <option key={opt.sku} value={opt.sku}>
                      {opt.sku} · {opt.name} (موجودی: {toPersianDigits(opt.availableQty)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">تعداد خروجی</span>
                <input
                  type="text"
                  value={dispatchQtyInput}
                  onChange={(e) => {
                    setDispatchQtyInput(e.target.value);
                    setDispatchError('');
                  }}
                  className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface tabular-nums"
                />
              </label>

              <div className="rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  پیش‌نمایش کسر لایه‌های FIFO:
                </span>
                {fifoPreview.layers.map((layer) => (
                  <div key={layer.id} className="flex items-center justify-between text-body-sm">
                    <span className="text-on-surface">
                      ورودی {layer.date} ({toPersianDigits(layer.take)} واحد)
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums" dir="ltr">
                      × {formatRial(layer.unitCost)}
                    </span>
                  </div>
                ))}
                <div className="border-t border-outline-variant pt-1.5 flex items-center justify-between">
                  <span className="font-title text-title-sm text-on-surface">بهای تمام‌شده خروج (COGS)</span>
                  <span className="font-title text-title-sm text-primary tabular-nums">
                    {formatRial(fifoPreview.totalCost)} ریال
                  </span>
                </div>
              </div>

              {dispatchError && (
                <p className="font-label text-label-sm text-error">{dispatchError}</p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer"
              >
                تایید حواله و صدور سند بهای تمام‌شده
              </button>
            </form>
          </div>
        </div>
      )}

      {/* New Batch Receipt Modal */}
      {receiptModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ثبت رسید ورود کالا"
          className="fixed inset-0 z-50 flex items-center justify-center px-gutter-md bg-on-surface/35 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-surface-container-lowest border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-title-md text-on-surface">ثبت رسید ورود لایه جدید انبار</h3>
              <button
                type="button"
                onClick={() => setReceiptModalOpen(false)}
                aria-label="بستن"
                className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form onSubmit={handleAddBatchSubmit} className="flex flex-col gap-gutter-sm">
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">کد کالا (SKU)</span>
                  <input
                    type="text"
                    required
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    dir="ltr"
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">گروه انبار</span>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as 'raw' | 'finished' | 'customs')}
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                  >
                    <option value="raw">مواد اولیه</option>
                    <option value="finished">کالای ساخته شده</option>
                    <option value="customs">اقلام گمرکی</option>
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">نام کالا / شرح لایه</span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                />
              </label>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">تعداد وارده</span>
                  <input
                    type="text"
                    required
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface-variant">فی واحد (ریال)</span>
                  <input
                    type="text"
                    required
                    value={newUnitCost}
                    onChange={(e) => setNewUnitCost(e.target.value)}
                    className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface tabular-nums"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">محل استقرار</span>
                <input
                  type="text"
                  required
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  className="px-gutter-md py-2 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface"
                />
              </label>
              <button
                type="submit"
                className="mt-gutter-xs w-full py-2.5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm cursor-pointer"
              >
                ثبت در کاردکس FIFO
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
