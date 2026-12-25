import type { InvoiceRecord } from '../types';
import type { PurchaseOrderRecord } from './purchaseOrders';

export interface PurchaseOrderInvoiceMatch {
  purchaseOrderId: string;
  invoiceId: string;
  matchedLines: Array<{
    sku: string;
    warehouse: string;
    invoicedQuantity: number;
    previouslyInvoicedQuantity: number;
    receivedQuantity: number;
    remainingReceivedQuantity: number;
  }>;
}

/**
 * Validates a supplier invoice against received purchase-order quantities.
 * The invoice remains the only payable document; this function creates no ledger entry
 * and does not post inventory. FIFO receipt posting remains owned by the invoice workflow.
 */
export function buildPurchaseOrderInvoiceMatch(
  order: PurchaseOrderRecord,
  invoice: InvoiceRecord,
  existingInvoices: InvoiceRecord[],
): PurchaseOrderInvoiceMatch {
  if (invoice.invoiceType !== 'purchase') {
    throw new Error('فقط فاکتور خرید تأمین‌کننده به سفارش خرید متصل می‌شود.');
  }
  if (invoice.status === 'پیش‌نویس' || invoice.status === 'ابطال‌شده') {
    throw new Error('فاکتور پیش‌نویس یا ابطال‌شده قابل تطبیق با سفارش نیست.');
  }
  if (invoice.stockPosted) {
    throw new Error('فاکتور قبلاً در موجودی ثبت شده و اتصال سفارش باید پیش از ثبت انبار انجام شود.');
  }
  if (!invoice.id.trim() || !order.id.trim() || invoice.purchaseOrderId !== order.id) {
    throw new Error('شناسه سفارش خرید در فاکتور با سفارش انتخاب‌شده مطابقت ندارد.');
  }
  if (order.status === 'پیش‌نویس' || order.status === 'لغوشده') {
    throw new Error('سفارش پیش‌نویس یا لغوشده قابل تطبیق با فاکتور نیست.');
  }
  const normalized = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const matchesSupplier = (partyCode?: string, partyName?: string) =>
    order.supplierPartyId && partyCode
      ? order.supplierPartyId.trim() === partyCode.trim()
      : normalized(order.supplierName) === normalized(partyName ?? '');
  const supplierMatches = matchesSupplier(invoice.partyCode, invoice.partyName);
  if (!supplierMatches || !invoice.partyName.trim()) {
    throw new Error('تأمین‌کننده فاکتور با تأمین‌کننده سفارش یکسان نیست.');
  }

  const orderLines = new Map<string, number>();
  for (const line of order.lines) {
    const key = `${normalized(line.warehouse)}::${normalized(line.sku)}`;
    orderLines.set(key, (orderLines.get(key) ?? 0) + line.receivedQuantity);
  }
  const alreadyBilled = new Map<string, number>();
  for (const prior of existingInvoices) {
    if (prior.id === invoice.id || prior.purchaseOrderId !== order.id ||
        prior.invoiceType !== 'purchase' || prior.status === 'ابطال‌شده') continue;
    if (!matchesSupplier(prior.partyCode, prior.partyName)) {
      throw new Error('یک فاکتور قبلی با تأمین‌کننده‌ای متفاوت به این سفارش متصل شده است.');
    }
    for (const line of prior.items) {
      const key = `${normalized(prior.warehouse)}::${normalized(line.sku)}`;
      alreadyBilled.set(key, (alreadyBilled.get(key) ?? 0) + line.quantity);
    }
  }

  const currentQuantities = new Map<string, number>();
  for (const line of invoice.items) {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new Error('مقدار ردیف فاکتور باید عددی مثبت باشد.');
    }
    const key = `${normalized(invoice.warehouse)}::${normalized(line.sku)}`;
    if (!orderLines.has(key)) {
      throw new Error(`کالای ${line.sku} در سفارش خرید دریافتی وجود ندارد.`);
    }
    currentQuantities.set(key, (currentQuantities.get(key) ?? 0) + line.quantity);
  }
  if (!currentQuantities.size) throw new Error('فاکتور خرید فاقد ردیف قابل تطبیق است.');

  const matchedLines: PurchaseOrderInvoiceMatch['matchedLines'] = [];
  for (const [key, invoicedQuantity] of currentQuantities) {
    const receivedQuantity = orderLines.get(key) ?? 0;
    const previouslyInvoicedQuantity = alreadyBilled.get(key) ?? 0;
    const remainingReceivedQuantity = receivedQuantity - previouslyInvoicedQuantity;
    if (remainingReceivedQuantity < 0 || invoicedQuantity > remainingReceivedQuantity) {
      throw new Error('مقدار فاکتور از مقدار دریافت‌شده و فاکتور‌نشده سفارش بیشتر است.');
    }
    const [warehouse, sku] = key.split('::');
    matchedLines.push({
      sku,
      warehouse,
      invoicedQuantity,
      previouslyInvoicedQuantity,
      receivedQuantity,
      remainingReceivedQuantity,
    });
  }

  return { purchaseOrderId: order.id, invoiceId: invoice.id, matchedLines };
}
