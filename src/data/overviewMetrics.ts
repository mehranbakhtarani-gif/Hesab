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


export interface OverviewAccountBalance {
  code: string;
  title: string;
  debit: number;
  credit: number;
  balance: number;
}

function parseOverviewAmount(value: string): number {
  const normalized = value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .trim()
    .replace(/[٬,،\\s]/g, '')
    .replace(/[−–]/g, '-');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.abs(parsed) : 0;
}

export function computeTopAccountBalances(
  journals: JournalEntry[],
  limit = 5,
): OverviewAccountBalance[] {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('تعداد حساب‌ها باید عدد صحیح مثبت باشد.');
  }
  const accounts = new Map<string, OverviewAccountBalance>();
  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    for (const line of journal.lines ?? []) {
      const code = line.accountCode
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[^0-9]/g, '');
      if (!code) continue;
      const row = accounts.get(code) ?? {
        code,
        title: line.accountTitle,
        debit: 0,
        credit: 0,
        balance: 0,
      };
      const amount = parseOverviewAmount(line.amount);
      if (line.side === 'BD') row.debit += amount;
      else row.credit += amount;
      row.balance = row.debit - row.credit;
      accounts.set(code, row);
    }
  }
  return Array.from(accounts.values())
    .sort((left, right) => Math.abs(right.balance) - Math.abs(left.balance) || left.code.localeCompare(right.code))
    .slice(0, limit);
}
