import type { CheckScheduleItem } from '../types';

export type CheckCashflowDirection = 'receivable' | 'payable';

export interface CheckCashflowDay {
  date: string;
  checks: CheckScheduleItem[];
  receivable: number;
  payable: number;
  net: number;
}

const DIGITS: Record<string, string> = {
  '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9',
  '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
};
const LEAP_REMAINDERS = new Set([1, 5, 9, 13, 17, 22, 26, 30]);

export function normalizeCheckDate(value: string): string | null {
  const ascii = value.trim().replace(/[۰-۹٠-٩]/g, digit => DIGITS[digit] ?? digit).replace(/[-.]/g, '/');
  const match = /^(\\d{4})\\/(\\d{1,2})\\/(\\d{1,2})$/.exec(ascii);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1200 || year > 1600 || month < 1 || month > 12) return null;
  const leap = LEAP_REMAINDERS.has(((year % 33) + 33) % 33);
  const maxDay = month <= 6 ? 31 : month <= 11 ? 30 : leap ? 30 : 29;
  return day >= 1 && day <= maxDay
    ? `${year}/${String(month).padStart(2, '0')}/${String(day).padStart(2, '0')}`
    : null;
}

export function getCheckMonthLength(year: number, month: number): number {
  if (month < 1 || month > 12) return 0;
  if (month <= 6) return 31;
  if (month <= 11) return 30;
  return LEAP_REMAINDERS.has(((year % 33) + 33) % 33) ? 30 : 29;
}

export function getCheckMonthWeekdayOffset(year: number, month: number): number {
  // 1403/01/01 was Wednesday; week columns are Saturday through Friday.
  const dayNumber = (targetYear: number, targetMonth: number, targetDay: number) => {
    let total = 0;
    for (let y = 1300; y < targetYear; y++) total += LEAP_REMAINDERS.has(((y % 33) + 33) % 33) ? 366 : 365;
    for (let y = targetYear; y < 1300; y++) total -= LEAP_REMAINDERS.has(((y % 33) + 33) % 33) ? 366 : 365;
    for (let m = 1; m < targetMonth; m++) total += m <= 6 ? 31 : m <= 11 ? 30 : (LEAP_REMAINDERS.has(((targetYear % 33) + 33) % 33) ? 30 : 29);
    return total + targetDay - 1;
  };
  const anchor = dayNumber(1403, 1, 1);
  return (((dayNumber(year, month, 1) - anchor + 4) % 7) + 7) % 7;
}

export function parseCheckAmountLabel(value: string): number | null {
  const ascii = value.trim().replace(/[۰-۹٠-٩]/g, digit => DIGITS[digit] ?? digit).replace(/,/g, '').replace(/\\s/g, '');
  const match = /^([+-]?)(\\d+(?:\\.\\d+)?)(M|m|میلیون)?$/.exec(ascii);
  if (!match) return null;
  const amount = Number(match[2]) * (match[3] ? 1_000_000 : 1);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function getCheckDirection(check: CheckScheduleItem): CheckCashflowDirection {
  return check.amountLabel.trim().startsWith('+') ? 'receivable' : 'payable';
}

export function aggregateCheckCashflow(
  checks: CheckScheduleItem[],
  year: number,
  month: number,
): Record<number, CheckCashflowDay> {
  const prefix = `${year}/${String(month).padStart(2, '0')}/`;
  const result: Record<number, CheckCashflowDay> = {};
  for (const check of checks) {
    if (check.settled) continue;
    const date = normalizeCheckDate(check.dueDateJalali ?? '');
    if (!date?.startsWith(prefix)) continue;
    const day = Number(date.slice(-2));
    const amount = parseCheckAmountLabel(check.amountLabel);
    if (amount === null) continue;
    const item = result[day] ?? { date, checks: [], receivable: 0, payable: 0, net: 0 };
    item.checks.push(check);
    if (getCheckDirection(check) === 'receivable') item.receivable += amount;
    else item.payable += amount;
    item.net = item.receivable - item.payable;
    result[day] = item;
  }
  return result;
}
