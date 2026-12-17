import type { FifoBatch, InvoiceItem, JournalEntry } from '../types';

export interface OverviewMetrics {
  totalJournals: number;
  postedJournals: number;
  pendingDrafts: number;
  totalDebit: number;
  totalCredit: number;
  isTrialBalanced: boolean;
  invoiceCount: number;
  openInvoiceCount: number;
  openReceivables: number;
  openPayables: number;
  inventoryValue: number;
  customsBatchCount: number;
}

export function computeOverviewMetrics(
  journals: JournalEntry[],
  invoices: InvoiceItem[],
  batches: FifoBatch[],
): OverviewMetrics {
  const posted = journals.filter((journal) => journal.status === 'posted');
  const totalDebit = posted.reduce((sum, journal) => sum + journal.debit, 0);
  const totalCredit = posted.reduce((sum, journal) => sum + journal.credit, 0);
  const openInvoices = invoices.filter((invoice) => invoice.status !== 'settled');
  return {
    totalJournals: journals.length,
    postedJournals: posted.length,
    pendingDrafts: journals.filter((journal) => journal.status === 'draft').length,
    totalDebit,
    totalCredit,
    isTrialBalanced: Math.abs(totalDebit - totalCredit) < 0.5,
    invoiceCount: invoices.length,
    openInvoiceCount: openInvoices.length,
    openReceivables: openInvoices.filter((invoice) => invoice.type === 'ar')
      .reduce((sum, invoice) => sum + invoice.amount, 0),
    openPayables: openInvoices.filter((invoice) => invoice.type === 'ap')
      .reduce((sum, invoice) => sum + invoice.amount, 0),
    inventoryValue: batches.reduce((sum, batch) => sum + batch.qtyRemaining * batch.unitCost, 0),
    customsBatchCount: batches.filter((batch) => batch.status === 'in_customs').length,
  };
}
