import type { JournalEntry } from '../types';

export interface FinancialReportMetrics {
  revenue: number;
  expenses: number;
  netProfit: number;
  totalAssets: number;
  currentAssets: number;
  currentLiabilities: number;
  currentRatio: number | null;
  trialDebit: number;
  trialCredit: number;
  isTrialBalanced: boolean;
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function parseAmount(value: string): number {
  const normalized = normalizeDigits(value).trim().replace(/[٬,،\s]/g, '').replace(/[−–]/g, '-');
  const multiplier = /m$/i.test(normalized) ? 1_000_000 : /k$/i.test(normalized) ? 1_000 : 1;
  const numeric = normalized.replace(/[mMkK]$/, '');
  const parsed = Number(numeric);
  return Number.isFinite(parsed) ? Math.abs(parsed) * multiplier : 0;
}

function accountPrefix(code: string): string {
  return normalizeDigits(code).replace(/[^0-9]/g, '').slice(0, 2);
}

export function computeFinancialReportMetrics(journals: JournalEntry[]): FinancialReportMetrics {
  let revenue = 0;
  let expenses = 0;
  let totalAssets = 0;
  let currentAssets = 0;
  let currentLiabilities = 0;
  let trialDebit = 0;
  let trialCredit = 0;

  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    for (const line of journal.lines ?? []) {
      const amount = parseAmount(line.amount);
      const isDebit = line.side === 'BD';
      if (isDebit) trialDebit += amount;
      else trialCredit += amount;

      const prefix = accountPrefix(line.accountCode);
      if (prefix.startsWith('6') || prefix.startsWith('7')) revenue += isDebit ? -amount : amount;
      if (prefix.startsWith('8')) expenses += isDebit ? amount : -amount;
      if (prefix.startsWith('1') || prefix.startsWith('2')) {
        totalAssets += isDebit ? amount : -amount;
        if (['10', '11', '12', '13', '14'].includes(prefix)) currentAssets += isDebit ? amount : -amount;
      }
      if (['30', '31', '32', '33'].includes(prefix)) currentLiabilities += isDebit ? -amount : amount;
    }
  }

  revenue = Math.max(0, revenue);
  expenses = Math.max(0, expenses);
  totalAssets = Math.max(0, totalAssets);
  currentAssets = Math.max(0, currentAssets);
  currentLiabilities = Math.max(0, currentLiabilities);
  return {
    revenue,
    expenses,
    netProfit: revenue - expenses,
    totalAssets,
    currentAssets,
    currentLiabilities,
    currentRatio: currentLiabilities > 0 ? currentAssets / currentLiabilities : null,
    trialDebit,
    trialCredit,
    isTrialBalanced: Math.abs(trialDebit - trialCredit) < 0.5,
  };
}


export interface MonthlyFinancialPoint {
  year: string;
  month: string;
  short: string;
  revenueM: number;
  expenseM: number;
  netM: number;
  info: string;
}

const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];

export function computeMonthlyFinancialTrend(journals: JournalEntry[]): MonthlyFinancialPoint[] {
  const periods = new Map<string, { revenue: number; expense: number }>();
  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    const date = normalizeDigits(journal.date);
    const [year, month] = date.split('/');
    const monthIndex = Number(month) - 1;
    if (!/^\d{4}$/.test(year ?? '') || monthIndex < 0 || monthIndex > 11) continue;
    const key = `${year}/${String(monthIndex + 1).padStart(2, '0')}`;
    const current = periods.get(key) ?? { revenue: 0, expense: 0 };
    for (const line of journal.lines ?? []) {
      const amount = parseAmount(line.amount);
      const prefix = accountPrefix(line.accountCode);
      if (prefix.startsWith('6') || prefix.startsWith('7')) current.revenue += line.side === 'BD' ? -amount : amount;
      if (prefix.startsWith('8')) current.expense += line.side === 'BD' ? amount : -amount;
    }
    periods.set(key, current);
  }
  return Array.from(periods.entries()).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => {
    const monthIndex = Number(key.split('/')[1]) - 1;
    const month = JALALI_MONTHS[monthIndex];
    const revenueM = Math.max(0, value.revenue) / 1_000_000;
    const expenseM = Math.max(0, value.expense) / 1_000_000;
    const netM = revenueM - expenseM;
    return {
      year: key.split('/')[0],
      month,
      short: month.slice(0, 3),
      revenueM,
      expenseM,
      netM,
      info: `${month}: درآمد ${revenueM.toFixed(1)}M · هزینه ${expenseM.toFixed(1)}M · سود ${netM >= 0 ? '+' : ''}${netM.toFixed(1)}M`,
    };
  });
}

export interface LedgerReportRow {
  code: string;
  title: string;
  debit: number;
  credit: number;
  balance: number;
  tone: 'positive' | 'neutral' | 'primary';
}

export function computeLedgerReport(
  journals: JournalEntry[],
  tab: 'trial' | 'pnl' | 'bs',
): { rows: LedgerReportRow[]; totalDebit: number; totalCredit: number; isBalanced: boolean } {
  const accounts = new Map<string, { title: string; debit: number; credit: number }>();
  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    for (const line of journal.lines ?? []) {
      const code = normalizeDigits(line.accountCode).replace(/[^0-9]/g, '');
      if (!code) continue;
      const prefix = code[0];
      if (tab === 'pnl' && !['6', '7', '8', '9'].includes(prefix)) continue;
      if (tab === 'bs' && !['1', '2', '3', '4', '5'].includes(prefix)) continue;
      const current = accounts.get(code) ?? { title: line.accountTitle, debit: 0, credit: 0 };
      if (line.side === 'BD') current.debit += parseAmount(line.amount);
      else current.credit += parseAmount(line.amount);
      accounts.set(code, current);
    }
  }
  const rows = Array.from(accounts.entries()).sort(([left], [right]) => left.localeCompare(right)).map(([code, value]) => ({
    code,
    title: value.title,
    debit: value.debit,
    credit: value.credit,
    balance: value.debit - value.credit,
    tone: code.startsWith('6') ? 'positive' as const : ['3', '4', '5'].includes(code[0]) ? 'primary' as const : 'neutral' as const,
  }));
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  return { rows, totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) < 0.5 };
}
