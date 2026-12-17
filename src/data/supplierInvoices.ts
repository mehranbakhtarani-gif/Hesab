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
  dueDate: string;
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
      !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ||
      !Number.isFinite(Date.parse(input.dueDate)) ||
      !Number.isFinite(Date.parse(createdAt))) {
    throw new Error('تاریخ فاکتور، سررسید یا زمان ثبت معتبر نیست.');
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

export interface SupplierInvoiceAccountMapping {
  inventory: { code: string; title: string };
  accountsPayable: { code: string; title: string };
  purchasePriceVariance: { code: string; title: string };
  bank: { code: string; title: string };
}

export interface SupplierInvoicePaymentInput {
  id: string;
  supplierInvoiceId: string;
  amount: number;
  paymentDate: string;
  bankReference: string;
}

export interface SupplierInvoicePayment extends SupplierInvoicePaymentInput {
  createdAt: string;
  reversalJournalId?: string;
  reversedAt?: string;
}

export interface SupplierInvoicePaymentJournalDraft {
  journalId: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  status: 'draft';
  lines: Array<{ accountCode: string; accountTitle: string; amount: string; side: 'BD' | 'BS' }>;
}

export interface SupplierInvoiceAccountingDraft {
  journalId: string;
  date: string;
  description: string;
  debit: number;
  credit: number;
  status: 'draft';
  lines: Array<{ accountCode: string; accountTitle: string; amount: string; side: 'BD' | 'BS' }>;
}

/** Builds a balanced draft only; it never posts the journal to the ledger. */
export function buildSupplierInvoiceAccountingDraft(
  invoice: SupplierInvoiceRecord,
  mapping: SupplierInvoiceAccountMapping,
): SupplierInvoiceAccountingDraft {
  const accounts = [mapping.inventory, mapping.accountsPayable, mapping.purchasePriceVariance, mapping.bank];
  if (accounts.some((account) => !account || !account.code.trim() || !account.title.trim()) ||
      new Set(accounts.map((account) => account.code.trim())).size !== 4) {
    throw new Error('کد و عنوان حساب‌های موجودی، پرداختنی، مغایرت خرید و بانک باید تکمیل و یکتا باشند.');
  }
  if (!Number.isSafeInteger(invoice.totalAmount) || invoice.totalAmount <= 0 ||
      !Number.isSafeInteger(invoice.totalReceivedCostBasis) || invoice.totalReceivedCostBasis < 0 ||
      !Number.isSafeInteger(invoice.totalPriceVariance) ||
      invoice.totalAmount !== invoice.totalReceivedCostBasis + invoice.totalPriceVariance) {
    throw new Error('مبالغ فاکتور برای تهیه سند حسابداری معتبر نیستند.');
  }
  const lines: SupplierInvoiceAccountingDraft['lines'] = [];
  if (invoice.totalReceivedCostBasis > 0) {
    lines.push({ accountCode: mapping.inventory.code.trim(), accountTitle: mapping.inventory.title.trim(), amount: String(invoice.totalReceivedCostBasis), side: 'BD' });
  }
  if (invoice.totalPriceVariance > 0) {
    lines.push({ accountCode: mapping.purchasePriceVariance.code.trim(), accountTitle: mapping.purchasePriceVariance.title.trim(), amount: String(invoice.totalPriceVariance), side: 'BD' });
  } else if (invoice.totalPriceVariance < 0) {
    lines.push({ accountCode: mapping.purchasePriceVariance.code.trim(), accountTitle: mapping.purchasePriceVariance.title.trim(), amount: String(Math.abs(invoice.totalPriceVariance)), side: 'BS' });
  }
  lines.push({ accountCode: mapping.accountsPayable.code.trim(), accountTitle: mapping.accountsPayable.title.trim(), amount: String(invoice.totalAmount), side: 'BS' });
  const debit = lines.filter((line) => line.side === 'BD').reduce((sum, line) => sum + Number(line.amount), 0);
  const credit = lines.filter((line) => line.side === 'BS').reduce((sum, line) => sum + Number(line.amount), 0);
  if (!Number.isSafeInteger(debit) || debit !== credit) throw new Error('سند پیشنهادی فاکتور متوازن نیست.');
  return {
    journalId: `AP-INV-${invoice.id}`,
    date: invoice.invoiceDate,
    description: `ثبت فاکتور تأمین‌کننده ${invoice.supplierInvoiceReference} - ${invoice.supplierName}`,
    debit,
    credit,
    status: 'draft',
    lines,
  };
}

/** Creates a balanced payment journal draft; payment itself is not posted to the ledger. */
export function buildSupplierInvoicePaymentJournalDraft(
  invoice: SupplierInvoiceRecord,
  payment: SupplierInvoicePayment,
  mapping: SupplierInvoiceAccountMapping,
): SupplierInvoicePaymentJournalDraft {
  if (!payment.id.trim() || payment.supplierInvoiceId !== invoice.id ||
      !payment.bankReference.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(payment.paymentDate) ||
      !Number.isFinite(Date.parse(payment.paymentDate)) ||
      !Number.isSafeInteger(payment.amount) || payment.amount <= 0 ||
      !Number.isFinite(Date.parse(payment.createdAt))) {
    throw new Error('اطلاعات پرداخت تأمین‌کننده معتبر نیست.');
  }
  const bank = mapping.bank;
  const payable = mapping.accountsPayable;
  if (!bank?.code.trim() || !bank.title.trim() || !payable?.code.trim() || !payable.title.trim() ||
      bank.code.trim() === payable.code.trim()) {
    throw new Error('کد و عنوان حساب بانک و پرداختنی باید معتبر و متفاوت باشند.');
  }
  return {
    journalId: `AP-PAY-${payment.id}`,
    date: payment.paymentDate,
    description: `پرداخت فاکتور ${invoice.supplierInvoiceReference} - مرجع ${payment.bankReference}`,
    debit: payment.amount,
    credit: payment.amount,
    status: 'draft',
    lines: [
      { accountCode: payable.code.trim(), accountTitle: payable.title.trim(), amount: String(payment.amount), side: 'BD' },
      { accountCode: bank.code.trim(), accountTitle: bank.title.trim(), amount: String(payment.amount), side: 'BS' },
    ],
  };
}

export function calculateSupplierInvoiceOutstanding(
  invoice: SupplierInvoiceRecord,
  payments: SupplierInvoicePayment[],
): { paidAmount: number; outstandingAmount: number } {
  const relevant = payments.filter((payment) => payment.supplierInvoiceId === invoice.id && !payment.reversedAt);
  const paidAmount = relevant.reduce((sum, payment) => sum + payment.amount, 0);
  if (!Number.isSafeInteger(paidAmount) || paidAmount < 0 || paidAmount > invoice.totalAmount) {
    throw new Error('مجموع پرداخت‌های فاکتور از مبلغ معتبر آن بیشتر است.');
  }
  return { paidAmount, outstandingAmount: invoice.totalAmount - paidAmount };
}

/** Builds the reversing journal for a posted supplier payment; it remains a draft. */
export function buildSupplierInvoicePaymentReversalJournalDraft(
  invoice: SupplierInvoiceRecord,
  payment: SupplierInvoicePayment,
  mapping: SupplierInvoiceAccountMapping,
): SupplierInvoicePaymentJournalDraft {
  if (!payment.id.trim() || payment.supplierInvoiceId !== invoice.id ||
      !payment.reversalJournalId || payment.reversedAt ||
      !Number.isSafeInteger(payment.amount) || payment.amount <= 0) {
    throw new Error('اطلاعات برگشت پرداخت معتبر نیست یا قبلاً برگشت شده است.');
  }
  const bank = mapping.bank;
  const payable = mapping.accountsPayable;
  if (!bank?.code.trim() || !bank.title.trim() || !payable?.code.trim() || !payable.title.trim() ||
      bank.code.trim() === payable.code.trim()) {
    throw new Error('کد و عنوان حساب بانک و پرداختنی باید معتبر و متفاوت باشند.');
  }
  return {
    journalId: payment.reversalJournalId,
    date: new Date().toISOString().slice(0, 10),
    description: `برگشت پرداخت فاکتور ${invoice.supplierInvoiceReference} - مرجع ${payment.bankReference}`,
    debit: payment.amount,
    credit: payment.amount,
    status: 'draft',
    lines: [
      { accountCode: bank.code.trim(), accountTitle: bank.title.trim(), amount: String(payment.amount), side: 'BD' },
      { accountCode: payable.code.trim(), accountTitle: payable.title.trim(), amount: String(payment.amount), side: 'BS' },
    ],
  };
}
