import type { InvoiceFifoConsumptionRecord, InvoiceRecord, PartyRecord } from '../types';
import type { PurchaseOrderRecord } from './purchaseOrders';

export interface PurchaseInvoiceMatchSummary {
  ok: true;
  orderId: string;
  invoicedQuantities: Record<string, number>;
  remainingReceivedQuantities: Record<string, number>;
  linkedInvoiceIds: string[];
}

export type PurchaseInvoiceMatchResult =
  | PurchaseInvoiceMatchSummary
  | { ok: false; message: string };

const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fa-IR');

/**
 * Validates a supplier invoice against actual receipts on one purchase order.
 * It only validates linkage; the canonical InvoiceRecord remains the sole
 * payable/accounting document. Draft and voided invoices are not counted as
 * posted liabilities, but active non-voided linked invoices reserve quantities.
 */
export function validatePurchaseInvoiceMatch(input: {
  order: PurchaseOrderRecord;
  invoice: InvoiceRecord;
  existingInvoices: InvoiceRecord[];
  supplierParty?: PartyRecord;
}): PurchaseInvoiceMatchResult {
  const { order, invoice, existingInvoices, supplierParty } = input;
  if (order.status === 'پیش‌نویس' || order.status === 'لغوشده') {
    return { ok: false, message: 'فقط سفارش تأییدشده و سفارش‌گذاری‌شده یا دارای دریافت قابل تطبیق است.' };
  }
  if (invoice.invoiceType !== 'purchase') {
    return { ok: false, message: 'فقط فاکتور خرید تأمین‌کننده به سفارش خرید متصل می‌شود.' };
  }
  if (!invoice.id.trim() || !invoice.invoiceNumber.trim() || !invoice.items.length) {
    return { ok: false, message: 'فاکتور باید شناسه، شماره و حداقل یک قلم معتبر داشته باشد.' };
  }
  if (invoice.status === 'ابطال‌شده') {
    return { ok: false, message: 'فاکتور ابطال‌شده قابل اتصال نیست.' };
  }
  if (invoice.stockPosted) {
    return { ok: false, message: 'فاکتور قبلاً در انبار ثبت شده؛ اتصال سفارش باید پیش از ثبت موجودی انجام شود.' };
  }
  if (invoice.purchaseOrderId && invoice.purchaseOrderId !== order.id) {
    return { ok: false, message: 'این فاکتور قبلاً به سفارش دیگری متصل شده است.' };
  }
  if (existingInvoices.some((candidate) =>
    candidate.id !== invoice.id &&
    candidate.invoiceNumber.trim() === invoice.invoiceNumber.trim() &&
    candidate.invoiceType === 'purchase' &&
    candidate.status !== 'ابطال‌شده'
  )) {
    return { ok: false, message: 'شماره این فاکتور خرید قبلاً ثبت شده است.' };
  }
  if (supplierParty) {
    if (order.supplierPartyId && order.supplierPartyId !== supplierParty.id) {
      return { ok: false, message: 'شناسه تأمین‌کننده با سفارش خرید مطابقت ندارد.' };
    }
    if (invoice.partyCode && invoice.partyCode !== supplierParty.code) {
      return { ok: false, message: 'کد تأمین‌کننده فاکتور با طرف حساب انتخاب‌شده مطابقت ندارد.' };
    }
    if (normalizeName(invoice.partyName) !== normalizeName(supplierParty.name) ||
        normalizeName(order.supplierName) !== normalizeName(supplierParty.name)) {
      return { ok: false, message: 'نام تأمین‌کننده فاکتور، سفارش و طرف حساب یکسان نیست.' };
    }
  } else if (normalizeName(invoice.partyName) !== normalizeName(order.supplierName)) {
    return { ok: false, message: 'نام تأمین‌کننده فاکتور با سفارش خرید مطابقت ندارد.' };
  }

  const linked = existingInvoices.filter((candidate) =>
    candidate.id !== invoice.id &&
    candidate.purchaseOrderId === order.id &&
    candidate.invoiceType === 'purchase' &&
    candidate.status !== 'ابطال‌شده'
  );
  const invoicedQuantities: Record<string, number> = {};
  const remainingReceivedQuantities: Record<string, number> = {};
  for (const line of order.lines) {
    const received = line.receivedQuantity;
    if (!Number.isSafeInteger(received) || received < 0) {
      return { ok: false, message: 'مقدار دریافت‌شده سفارش معتبر نیست.' };
    }
    let alreadyInvoiced = 0;
    for (const prior of linked) {
      if (prior.warehouse !== line.warehouse) continue;
      for (const priorItem of prior.items.filter((item) => item.sku === line.sku)) {
        if (!Number.isSafeInteger(priorItem.quantity) || priorItem.quantity <= 0) {
          return { ok: false, message: 'مقدار یکی از فاکتورهای قبلی معتبر نیست.' };
        }
        alreadyInvoiced += priorItem.quantity;
        if (!Number.isSafeInteger(alreadyInvoiced)) {
          return { ok: false, message: 'جمع مقدار فاکتورهای قبلی از محدوده عددی مجاز بیشتر است.' };
        }
      }
    }
    if (alreadyInvoiced < 0 || alreadyInvoiced > received) {
      return { ok: false, message: 'فاکتورهای قبلی بیش از مقدار دریافتی این سفارش را پوشش داده‌اند.' };
    }
    invoicedQuantities[line.inventoryItemId] = alreadyInvoiced;
    remainingReceivedQuantities[line.inventoryItemId] = received - alreadyInvoiced;
  }

  const candidateByItem = new Map<string, number>();
  for (const item of invoice.items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      return { ok: false, message: 'مقدار اقلام فاکتور باید عدد صحیح مثبت باشد.' };
    }
    const matchingLines = order.lines.filter((line) =>
      line.sku === item.sku && invoice.warehouse === line.warehouse
    );
    if (matchingLines.length !== 1) {
      return { ok: false, message: matchingLines.length
        ? 'به‌دلیل تکرار کد کالا در چند انبار، تطبیق فاکتور مبهم است.'
        : `کالای با کد ${item.sku} در سفارش این انبار وجود ندارد.` };
    }
    const line = matchingLines[0];
    const nextQuantity = (candidateByItem.get(line.inventoryItemId) ?? 0) + item.quantity;
    if (!Number.isSafeInteger(nextQuantity)) {
      return { ok: false, message: 'جمع مقدار اقلام فاکتور از محدوده عددی مجاز بیشتر است.' };
    }
    candidateByItem.set(line.inventoryItemId, nextQuantity);
  }

  for (const [itemId, quantity] of candidateByItem) {
    const line = order.lines.find((candidate) => candidate.inventoryItemId === itemId)!;
    const available = remainingReceivedQuantities[itemId];
    if (quantity > available) {
      return { ok: false, message: `مقدار فاکتور برای ${line.productName} از دریافت تأییدشده بیشتر است.` };
    }
    invoicedQuantities[itemId] += quantity;
    remainingReceivedQuantities[itemId] -= quantity;
  }

  return {
    ok: true,
    orderId: order.id,
    invoicedQuantities,
    remainingReceivedQuantities,
    linkedInvoiceIds: [...linked.map((candidate) => candidate.id), invoice.id],
  };
}

/** Returns a copy of the canonical supplier invoice with a validated PO link. */
export function linkPurchaseInvoiceToOrder(input: {
  order: PurchaseOrderRecord;
  invoice: InvoiceRecord;
  existingInvoices: InvoiceRecord[];
  supplierParty?: PartyRecord;
}): InvoiceRecord {
  const validation = validatePurchaseInvoiceMatch(input);
  if (!validation.ok) throw new Error(validation.message);
  return { ...input.invoice, purchaseOrderId: input.order.id };
}

/** Computes the inventory carrying value represented by this invoice's received PO quantities. */
export function getPurchaseInvoiceReceiptValue(
  order: PurchaseOrderRecord,
  invoice: InvoiceRecord,
  existingInvoices: InvoiceRecord[] = [],
): number {
  if (invoice.purchaseOrderId !== order.id || invoice.invoiceType !== 'purchase') {
    throw new Error('فاکتور خرید به سفارش موردنظر متصل نیست.');
  }
  const prior = existingInvoices.filter((candidate) =>
    candidate.id !== invoice.id &&
    candidate.purchaseOrderId === order.id &&
    candidate.invoiceType === 'purchase' &&
    candidate.status !== 'ابطال‌شده'
  );
  let totalValue = 0;
  const requestedByLine = new Map<string, number>();
  for (const item of invoice.items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('مقدار اقلام فاکتور باید عدد صحیح مثبت باشد.');
    }
    const matches = order.lines.filter((line) =>
      line.sku === item.sku && line.warehouse === invoice.warehouse
    );
    if (matches.length !== 1) throw new Error('ردیف فاکتور با قلم سفارش به‌طور یکتا تطبیق ندارد.');
    const line = matches[0];
    requestedByLine.set(line.inventoryItemId, (requestedByLine.get(line.inventoryItemId) ?? 0) + item.quantity);
  }

  for (const [inventoryItemId, requestedQty] of requestedByLine) {
    const line = order.lines.find((candidate) => candidate.inventoryItemId === inventoryItemId)!;
    let priorQty = 0;
    for (const candidate of prior) {
      if (candidate.warehouse !== line.warehouse) continue;
      for (const priorItem of candidate.items.filter((item) => item.sku === line.sku)) {
        if (!Number.isSafeInteger(priorItem.quantity) || priorItem.quantity <= 0) {
          throw new Error('مقدار یکی از فاکتورهای قبلی معتبر نیست.');
        }
        priorQty += priorItem.quantity;
        if (!Number.isSafeInteger(priorQty)) {
          throw new Error('جمع مقدار فاکتورهای قبلی از محدوده عددی مجاز بیشتر است.');
        }
      }
    }
    if (priorQty + requestedQty > line.receivedQuantity) {
      throw new Error('مقدار تخصیص‌یافته فاکتور از دریافت واقعی سفارش بیشتر است.');
    }

    const receipts = (order.receipts ?? [])
      .filter((receipt) => receipt.inventoryItemId === inventoryItemId)
      .slice();
    if (!receipts.length) {
      if (line.receivedQuantity <= 0 || !Number.isSafeInteger(line.receivedValue) || line.receivedValue < 0) {
        throw new Error('برای قلم فاکتور، بهای دریافت‌شده معتبر نیست.');
      }
      const value = Math.round(requestedQty * line.receivedValue / line.receivedQuantity);
      if (!Number.isSafeInteger(value) || !Number.isSafeInteger(totalValue + value)) {
        throw new Error('ارزش موجودی فاکتور از محدوده عددی مجاز بیشتر است.');
      }
      totalValue += value;
      continue;
    }

    let skip = priorQty;
    let remaining = requestedQty;
    let lineValue = 0;
    for (const receipt of receipts) {
      if (!Number.isSafeInteger(receipt.quantity) || receipt.quantity <= 0 ||
          !Number.isSafeInteger(receipt.unitCost) || receipt.unitCost < 0) {
        throw new Error('اطلاعات لایه دریافت سفارش معتبر نیست.');
      }
      const skipped = Math.min(skip, receipt.quantity);
      skip -= skipped;
      const available = receipt.quantity - skipped;
      const allocated = Math.min(remaining, available);
      const value = allocated * receipt.unitCost;
      if (!Number.isSafeInteger(value) || !Number.isSafeInteger(lineValue + value)) {
        throw new Error('ارزش موجودی فاکتور از محدوده عددی مجاز بیشتر است.');
      }
      lineValue += value;
      remaining -= allocated;
      if (remaining === 0) break;
    }
    if (remaining > 0) throw new Error('رسیدهای ثبت‌شده برای پوشش مقدار فاکتور کافی نیستند.');
    if (!Number.isSafeInteger(totalValue + lineValue)) {
      throw new Error('ارزش کل فاکتور از محدوده عددی مجاز بیشتر است.');
    }
    totalValue += lineValue;
  }
  return totalValue;
}


export type PurchaseInvoiceValueMatchResult =
  | { ok: true; invoiceNetValue: number; receivedValue: number }
  | { ok: false; message: string };

/** Prevents posting a linked supplier invoice whose net value differs from the actual received FIFO value. */
export function validatePurchaseInvoiceValueMatch(input: {
  order: PurchaseOrderRecord;
  invoice: InvoiceRecord;
  existingInvoices: InvoiceRecord[];
}): PurchaseInvoiceValueMatchResult {
  const { order, invoice, existingInvoices } = input;
  if (invoice.purchaseOrderId !== order.id || invoice.invoiceType !== 'purchase') {
    return { ok: false, message: 'فاکتور خرید به سفارش موردنظر متصل نیست.' };
  }
  let receivedValue: number;
  try {
    receivedValue = getPurchaseInvoiceReceiptValue(order, invoice, existingInvoices);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'محاسبه ارزش رسیدهای سفارش ناموفق بود.' };
  }
  const invoiceNetValue = invoice.amount - (invoice.vatAmount ?? 0);
  if (!Number.isSafeInteger(invoiceNetValue) || invoiceNetValue < 0 ||
      !Number.isSafeInteger(receivedValue) || receivedValue < 0) {
    return { ok: false, message: 'ارزش خالص فاکتور یا ارزش رسیدهای FIFO معتبر نیست.' };
  }
  if (Math.abs(invoiceNetValue - receivedValue) > 1) {
    return {
      ok: false,
      message: `ارزش خالص فاکتور (${invoiceNetValue}) با ارزش FIFO کالای دریافت‌شده (${receivedValue}) برابر نیست؛ ثبت حسابداری متوقف شد.`,
    };
  }
  return { ok: true, invoiceNetValue, receivedValue };
}


/**
 * Resolves the exact PO receipt FIFO layers allocated to one supplier invoice.
 * When multiple supplier invoices share a PO, historical receipt allocation is
 * not persisted yet; fail closed rather than guessing which receipt belongs to
 * which invoice.
 */
export function getPurchaseInvoiceFifoAllocations(
  order: PurchaseOrderRecord,
  invoice: InvoiceRecord,
  existingInvoices: InvoiceRecord[],
): InvoiceFifoConsumptionRecord[] {
  if (invoice.invoiceType !== 'purchase' || invoice.purchaseOrderId !== order.id) {
    throw new Error('فاکتور خرید به سفارش موردنظر متصل نیست.');
  }
  const otherLinkedInvoices = existingInvoices.filter((candidate) =>
    candidate.id !== invoice.id &&
    candidate.purchaseOrderId === order.id &&
    candidate.invoiceType === 'purchase' &&
    candidate.status !== 'ابطال‌شده'
  );
  if (otherLinkedInvoices.length > 0) {
    throw new Error('تخصیص لایه‌های FIFO برای چند فاکتور یک سفارش هنوز قطعی نیست؛ مرجوعی/تخصیص خودکار متوقف شد.');
  }
  const receipts = order.receipts ?? [];
  if (receipts.length === 0) throw new Error('رسیدهای FIFO سفارش برای اتصال به فاکتور پیدا نشد.');
  const receiptIds = new Set<string>();
  const receivedByItem = new Map<string, number>();
  for (const receipt of receipts) {
    if (!receipt.id.trim() || receiptIds.has(receipt.id) ||
        !receipt.inventoryItemId.trim() ||
        !Number.isSafeInteger(receipt.quantity) || receipt.quantity <= 0 ||
        !Number.isSafeInteger(receipt.unitCost) || receipt.unitCost < 0 ||
        !Number.isSafeInteger(receipt.quantity * receipt.unitCost)) {
      throw new Error('شناسه، مقدار یا بهای یکی از رسیدهای FIFO معتبر نیست.');
    }
    receiptIds.add(receipt.id);
    const received = (receivedByItem.get(receipt.inventoryItemId) ?? 0) + receipt.quantity;
    if (!Number.isSafeInteger(received)) {
      throw new Error('جمع مقدار رسیدهای FIFO از محدوده عددی مجاز بیشتر است.');
    }
    receivedByItem.set(receipt.inventoryItemId, received);
  }
  const allocations: InvoiceFifoConsumptionRecord[] = [];
  const receiptRemaining = new Map(receipts.map((receipt) => [receipt.id, receipt.quantity]));
  const invoiceLineIds = new Set<string>();
  for (const item of invoice.items) {
    if (!item.id.trim() || invoiceLineIds.has(item.id)) {
      throw new Error('شناسه ردیف‌های فاکتور برای تخصیص FIFO باید یکتا و معتبر باشد.');
    }
    invoiceLineIds.add(item.id);
    const matches = order.lines.filter((line) =>
      line.sku === item.sku && line.warehouse === invoice.warehouse
    );
    if (matches.length !== 1) throw new Error('قلم فاکتور با سفارش خرید به‌طور یکتا تطبیق ندارد.');
    const orderLine = matches[0];
    let remaining = item.quantity;
    if (!Number.isSafeInteger(remaining) || remaining <= 0) {
      throw new Error('مقدار فاکتور برای تخصیص FIFO معتبر نیست.');
    }
    for (const receipt of receipts.filter((entry) => entry.inventoryItemId === orderLine.inventoryItemId)) {
      if (remaining <= 0) break;
      const availableOnReceipt = receiptRemaining.get(receipt.id) ?? 0;
      const allocated = Math.min(remaining, availableOnReceipt);
      if (allocated <= 0) continue;
      const layerId = `po-receipt-${order.id}-${receipt.id}`;
      const totalCost = allocated * receipt.unitCost;
      if (!Number.isSafeInteger(totalCost)) throw new Error('بهای لایه FIFO از محدوده عددی مجاز بیشتر است.');
      receiptRemaining.set(receipt.id, availableOnReceipt - allocated);
      allocations.push({
        invoiceLineId: item.id,
        inventoryItemId: orderLine.inventoryItemId,
        sku: orderLine.sku,
        layerId,
        lotNumber: `PO-${order.orderNumber}-${receipt.id}`,
        quantity: allocated,
        unitCost: receipt.unitCost,
        totalCost,
      });
      remaining -= allocated;
    }
    if (remaining > 0) throw new Error('رسیدهای FIFO برای پوشش مقدار فاکتور کافی نیستند.');
  }
  return allocations;
}
