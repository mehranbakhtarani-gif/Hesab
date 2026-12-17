import type { InvoiceItem } from '../types';

export type InvoiceDueMode = 'receivable' | 'payable';
export interface InvoiceDueDay {
  dateKey: string;
  count: number;
  amount: number;
  items: Array<{ id: string; counterparty: string; amount: number; docNumber: string }>;
}

function asciiDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, digit => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
  });
}

function validJalaliDate(value: string, year: string): string | null {
  const normalized = asciiDigits(value.trim()).replace(/-/g, '/');
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized);
  if (!match || match[1] !== year) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = month >= 1 && month <= 6 ? 31 : month >= 7 && month <= 12 ? 30 : 0;
  if (!maxDay || day < 1 || day > maxDay) return null;
  return `${match[1]}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`;
}

export function aggregateInvoiceDueDates(
  invoices: InvoiceItem[],
  year: string,
  mode: InvoiceDueMode,
): Record<string, InvoiceDueDay> {
  const result: Record<string, InvoiceDueDay> = {};
  const expectedType = mode === 'receivable' ? 'ar' : 'ap';

  for (const invoice of invoices) {
    if (invoice.type !== expectedType || invoice.status === 'settled') continue;
    const dateKey = validJalaliDate(invoice.dueDate, year);
    if (!dateKey || !Number.isFinite(invoice.amount) || invoice.amount <= 0) continue;
    const day = result[dateKey] ?? (result[dateKey] = {
      dateKey, count: 0, amount: 0, items: [],
    });
    day.count += 1;
    day.amount += invoice.amount;
    day.items.push({
      id: invoice.id,
      counterparty: invoice.counterparty,
      amount: invoice.amount,
      docNumber: invoice.docNumber,
    });
  }

  return result;
}
