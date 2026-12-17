import type { PurchaseOrderDraft } from './purchaseOrders';

export interface SupplierInvoiceLineInput {
  sku: string;
  quantity: number;
  unitPrice: number;
}

export interface SupplierInvoiceInput {
  id: string;
  supplierInvoiceReference: string;
  invoiceDate: string;
  supplierName: string;
  purchaseOrderId: string;
  lines: SupplierInvoiceLineInput[];
}

export interface SupplierInvoiceLineResult extends SupplierInvoiceLineInput {
  billedAmount: number;
  receivedAverageUnitCost: number;
  receivedCostBasis: number;
  priceVariance: number;
}

export interface SupplierInvoiceRecord extends SupplierInvoiceInput {
  status: 'matched' | 'price_variance';
  totalAmount: number;
  totalReceivedCostBasis: number;
  totalPriceVariance: number;
  createdAt: string;
  lines: SupplierInvoiceLineResult[];
}

function assertMoney(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(label);
}

/**
 * Matches supplier-billed quantities to received PO quantities and compares
 * billed prices with the actual FIFO receipt cost captured on the PO line.
 * Tax, freight, discounts and currency conversion are intentionally excluded.
 */
export function buildSupplierInvoiceRecord(
  order: PurchaseOrderDraft,
  input: SupplierInvoiceInput,
  existingInvoices: SupplierInvoiceRecord[] = [],
  createdAt = new Date().toISOString(),
): SupplierInvoiceRecord {
  if (!input.id.trim() || !input.supplierInvoiceReference.trim() ||
      !input.supplierName.trim() || !input.purchaseOrderId.trim()) {
    throw new Error('شناسه، شماره فاکتور، تأمین‌کننده و سفارش خرید الزامی است.');
  }
  if (input.purchaseOrderId !== order.id) throw new Error('فاکتور به سفارش خرید انتخاب‌شده تعلق ندارد.');
  if (order.supplierName?.trim().toLocaleLowerCase() !== input.supplierName.trim().toLocaleLowerCase()) {
    throw new Error('نام تأمین‌کننده فاکتور با سفارش خرید مطابقت ندارد.');
  }
  if (order.status !== 'partially_received' && order.status !== 'received') {
    throw new Error('ثبت فاکتور فقط پس از دریافت بخشی از کالا امکان‌پذیر است.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.invoiceDate) ||
      !Number.isFinite(Date.parse(input.invoiceDate)) ||
      !Number.isFinite(Date.parse(createdAt))) {
    throw new Error('تاریخ فاکتور یا زمان ثبت معتبر نیست.');
  }
  if (!input.lines.length) throw new Error('فاکتور باید حداقل یک ردیف داشته باشد.');
  if (existingInvoices.some((invoice) =>
    invoice.supplierName.trim().toLocaleLowerCase() === input.supplierName.trim().toLocaleLowerCase() &&
    invoice.supplierInvoiceReference.trim().toLocaleLowerCase() === input.supplierInvoiceReference.trim().toLocaleLowerCase()
  )) throw new Error('شماره فاکتور این تأمین‌کننده قبلاً ثبت شده است.');

  const lineResults = input.lines.map((line) => {
    if (!line.sku.trim() || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) {
      throw new Error('کد کالا و مقدار فاکتور معتبر نیست.');
    }
    assertMoney(line.unitPrice, 'قیمت واحد فاکتور باید عدد صحیح نامنفی باشد.');
    const orderLine = order.lines.find((candidate) => candidate.sku === line.sku);
    if (!orderLine) throw new Error(`کالای ${line.sku} در سفارش خرید وجود ندارد.`);
    const receivedQty = orderLine.receivedQuantity ?? 0;
    const previouslyBilledQty = existingInvoices
      .filter((invoice) => invoice.purchaseOrderId === order.id)
      .flatMap((invoice) => invoice.lines)
      .filter((prior) => prior.sku === line.sku)
      .reduce((sum, prior) => sum + prior.quantity, 0);
    if (line.quantity > receivedQty - previouslyBilledQty) {
      throw new Error(`مقدار فاکتور از مقدار دریافت‌شده و فاکتورنشده بیشتر است: ${line.sku}`);
    }
    const receivedValue = orderLine.receivedValue ?? 0;
    const receivedAverageUnitCost = receivedQty > 0 ? receivedValue / receivedQty : 0;
    const receivedCostBasis = Math.round(line.quantity * receivedAverageUnitCost);
    const billedAmount = line.quantity * line.unitPrice;
    if (!Number.isSafeInteger(billedAmount)) throw new Error('مبلغ ردیف فاکتور از محدوده مجاز بیشتر است.');
    return {
      ...line,
      billedAmount,
      receivedAverageUnitCost,
      receivedCostBasis,
      priceVariance: billedAmount - receivedCostBasis,
    };
  });
  if (new Set(lineResults.map((line) => line.sku)).size !== lineResults.length) {
    throw new Error('هر کالا باید فقط یک‌بار در فاکتور درج شود.');
  }
  const totalAmount = lineResults.reduce((sum, line) => sum + line.billedAmount, 0);
  const totalReceivedCostBasis = lineResults.reduce((sum, line) => sum + line.receivedCostBasis, 0);
  const totalPriceVariance = totalAmount - totalReceivedCostBasis;
  if (![totalAmount, totalReceivedCostBasis, totalPriceVariance].every(Number.isSafeInteger)) {
    throw new Error('جمع مبالغ فاکتور از محدوده عددی مجاز بیشتر است.');
  }
  return {
    ...input,
    supplierInvoiceReference: input.supplierInvoiceReference.trim(),
    supplierName: input.supplierName.trim(),
    status: totalPriceVariance === 0 ? 'matched' : 'price_variance',
    totalAmount,
    totalReceivedCostBasis,
    totalPriceVariance,
    createdAt,
    lines: lineResults,
  };
}
