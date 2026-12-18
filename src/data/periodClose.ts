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
        assets += account.normalSide === 'بد' ? debit - credit : credit - debit;
        classifiedLines += 1;
      } else if (account.group === 'بدهی') {
        liabilities += account.normalSide === 'بس' ? credit - debit : debit - credit;
        classifiedLines += 1;
      } else if (account.group === 'سرمایه') {
        equity += account.normalSide === 'بس' ? credit - debit : debit - credit;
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
