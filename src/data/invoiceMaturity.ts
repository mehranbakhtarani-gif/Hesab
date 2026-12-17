import type { InvoiceItem } from '../types';

export type InvoiceMaturityBucket = 'all' | 'overdue' | 'today' | 'week' | 'month' | 'later';

const LEAP_REMAINDERS = new Set([1, 5, 9, 13, 17, 22, 26, 30]);
const digitMap: Record<string, string> = {
  '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9',
  '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
};

function normalizeDate(value: string): { year: number; month: number; day: number } | null {
  const ascii = value.trim().replace(/[۰-۹٠-٩]/g, digit => digitMap[digit] ?? digit).replace(/[-.]/g, '/');
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(ascii);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1200 || year > 1600 || month < 1 || month > 12) return null;
  const leap = LEAP_REMAINDERS.has(((year % 33) + 33) % 33);
  const maxDay = month <= 6 ? 31 : month <= 11 ? 30 : leap ? 30 : 29;
  return day >= 1 && day <= maxDay ? { year, month, day } : null;
}

function dayNumber(date: { year: number; month: number; day: number }): number {
  let total = 0;
  for (let year = 1300; year < date.year; year++) total += LEAP_REMAINDERS.has(((year % 33) + 33) % 33) ? 366 : 365;
  for (let year = date.year; year < 1300; year++) total -= LEAP_REMAINDERS.has(((year % 33) + 33) % 33) ? 366 : 365;
  for (let month = 1; month < date.month; month++) {
    total += month <= 6 ? 31 : month <= 11 ? 30 : (LEAP_REMAINDERS.has(((date.year % 33) + 33) % 33) ? 30 : 29);
  }
  return total + date.day - 1;
}

export function diffJalaliDays(targetDate: string, today: string): number | null {
  const target = normalizeDate(targetDate);
  const reference = normalizeDate(today);
  return target && reference ? dayNumber(target) - dayNumber(reference) : null;
}

export function classifyInvoiceMaturity(
  invoice: InvoiceItem,
  todayJalali?: string,
): Exclude<InvoiceMaturityBucket, 'all'> | null {
  if (invoice.status === 'settled' || !Number.isFinite(invoice.amount) || invoice.amount <= 0) return null;
  const today = todayJalali ?? getTodayJalali();
  if (!today) return null;
  const days = diffJalaliDays(invoice.dueDate, today);
  if (days === null) return null;
  if (days < 0) return 'overdue';
  if (days === 0) return 'today';
  if (days <= 7) return 'week';
  if (days <= 30) return 'month';
  return 'later';
}

export function getTodayJalali(date = new Date()): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-persian', {
      year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const get = (type: string) => parts.find(part => part.type === type)?.value;
    const year = get('year');
    const month = get('month');
    const day = get('day');
    return year && month && day ? `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}` : null;
  } catch {
    return null;
  }
}

export function summarizeInvoiceMaturity(invoices: InvoiceItem[], todayJalali: string) {
  const keys: Exclude<InvoiceMaturityBucket, 'all'>[] = ['overdue', 'today', 'week', 'month', 'later'];
  const summary = Object.fromEntries(keys.map(key => [key, { count: 0, receivable: 0, payable: 0 }])) as Record<
    Exclude<InvoiceMaturityBucket, 'all'>, { count: number; receivable: number; payable: number }
  >;
  for (const invoice of invoices) {
    const bucket = classifyInvoiceMaturity(invoice, todayJalali);
    if (!bucket) continue;
    summary[bucket].count += 1;
    if (invoice.type === 'ar') summary[bucket].receivable += invoice.amount;
    else summary[bucket].payable += invoice.amount;
  }
  return summary;
}

export function summarizeOpenInvoiceBalances(invoices: InvoiceItem[]): { receivable: number; payable: number } {
  return invoices.reduce((totals, invoice) => {
    if (invoice.status === 'settled' || !Number.isFinite(invoice.amount) || invoice.amount <= 0) return totals;
    if (invoice.type === 'ar') totals.receivable += invoice.amount;
    else totals.payable += invoice.amount;
    return totals;
  }, { receivable: 0, payable: 0 });
}
