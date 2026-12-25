import { AccountNode, JournalEntry } from '../types';

export interface BalanceSheetEquation {
  assets: number;
  liabilities: number;
  equity: number;
  currentYearResult: number;
  liabilitiesAndEquity: number;
  difference: number;
  classifiedLines: number;
  unclassifiedLines: number;
}

/**
 * Calculates the balance-sheet equation from posted journal lines only.
 * Account matching uses the longest known account-code prefix, so detail
 * postings can be classified against the configured chart of accounts.
 */
export function calculateBalanceSheetEquation(
  accounts: AccountNode[],
  journals: JournalEntry[],
): BalanceSheetEquation {
  const sortedAccounts = [...accounts].sort((a, b) => b.code.length - a.code.length);
  let assets = 0;
  let liabilities = 0;
  let equity = 0;
  let currentYearResult = 0;
  let classifiedLines = 0;
  let unclassifiedLines = 0;

  for (const journal of journals) {
    if (journal.status !== 'قطعی') continue;
    const lines = journal.lineItems?.length
      ? journal.lineItems
      : [{
          accountCode: journal.accountCode,
          accountName: journal.accountName,
          description: journal.description,
          partyName: journal.partyName,
          debit: journal.debit,
          credit: journal.credit,
        }];

    for (const line of lines) {
      const account = sortedAccounts.find((candidate) => line.accountCode === candidate.code || line.accountCode.startsWith(candidate.code));
      if (!account) {
        unclassifiedLines += 1;
        continue;
      }
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      if (account.group === 'دارایی') {
        assets += debit - credit;
        classifiedLines += 1;
      } else if (account.group === 'بدهی') {
        liabilities += credit - debit;
        classifiedLines += 1;
      } else if (account.group === 'سرمایه') {
        equity += credit - debit;
        classifiedLines += 1;
      } else if (account.group === 'درآمد' || account.group === 'هزینه') {
        currentYearResult += credit - debit;
        classifiedLines += 1;
      }
    }
  }

  const liabilitiesAndEquity = liabilities + equity + currentYearResult;
  return {
    assets,
    liabilities,
    equity,
    currentYearResult,
    liabilitiesAndEquity,
    difference: assets - liabilitiesAndEquity,
    classifiedLines,
    unclassifiedLines,
  };
}

/** Normalize a Jalali year/date prefix to ASCII digits for durable lock keys. */
export function normalizeFiscalYear(value: string): string {
  const ascii = (value ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632));
  // Native <input type="date"> controls return Gregorian ISO dates. Convert
  // those years through the Persian calendar before comparing fiscal locks.
  const gregorian = ascii.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (gregorian && Number(gregorian[1]) >= 1600 && Number(gregorian[1]) <= 2500) {
    const [, year, month, day] = gregorian;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12));
    if (date.getUTCFullYear() !== Number(year) ||
        date.getUTCMonth() !== Number(month) - 1 ||
        date.getUTCDate() !== Number(day)) return '';
    const persianYear = new Intl.DateTimeFormat('en-US-u-ca-persian', {
      year: 'numeric',
      timeZone: 'UTC',
    }).formatToParts(date).find((part) => part.type === 'year')?.value;
    return /^\d{4}$/.test(persianYear ?? '') ? persianYear! : '';
  }
  const normalized = ascii.replace(/-/g, '/');
  const match = normalized.match(/^(\d{4})(?:\/(\d{1,2})(?:\/(\d{1,2}))?)?$/);
  if (!match) return '';
  const month = match[2] ? Number(match[2]) : undefined;
  const day = match[3] ? Number(match[3]) : undefined;
  if ((month !== undefined && (month < 1 || month > 12)) ||
      (day !== undefined && (day < 1 || day > 31))) return '';
  return match[1];
}

export function isFiscalYearLocked(lockedYears: string[], date: string): boolean {
  const targetYear = normalizeFiscalYear(date);
  return Boolean(targetYear) && lockedYears.some((year) => normalizeFiscalYear(year) === targetYear);
}
