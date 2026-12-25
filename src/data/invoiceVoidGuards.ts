export type InvoiceVoidCandidate = {
  id: string;
  status: string;
  date: string;
  stockPosted?: boolean;
};

export type InvoiceVoidBlockReason = 'stock-posted' | 'locked-period';

export function getSingleInvoiceVoidBlockReason(
  invoice: InvoiceVoidCandidate,
  isFiscalYearLocked: (date: string) => boolean,
  today: string,
): InvoiceVoidBlockReason | null {
  if (invoice.stockPosted) return 'stock-posted';
  if (isFiscalYearLocked(invoice.date) || isFiscalYearLocked(today)) return 'locked-period';
  return null;
}

export function getBulkInvoiceVoidBlockReason(
  invoices: InvoiceVoidCandidate[],
  isFiscalYearLocked: (date: string) => boolean,
  today: string,
): InvoiceVoidBlockReason | null {
  const pending = invoices.filter((invoice) => invoice.status !== 'ابطال‌شده');
  if (pending.some((invoice) => invoice.stockPosted)) return 'stock-posted';
  if (pending.some((invoice) => isFiscalYearLocked(invoice.date)) || isFiscalYearLocked(today)) {
    return 'locked-period';
  }
  return null;
}
