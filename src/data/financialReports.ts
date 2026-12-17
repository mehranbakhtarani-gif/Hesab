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
      if (prefix.startsWith('6')) revenue += isDebit ? -amount : amount;
      if (prefix.startsWith('7') || prefix.startsWith('8')) expenses += isDebit ? amount : -amount;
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
