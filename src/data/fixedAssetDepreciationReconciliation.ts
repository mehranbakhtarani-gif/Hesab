import type { FixedAsset, JournalEntry } from '../types';

export interface FixedAssetDepreciationReconciliation {
  subledgerAccumulated: number;
  ledgerAccumulated: number;
  difference: number;
  depreciationJournalCount: number;
  postedLedgerLineCount: number;
  legacyDisposalDebit: number;
  duplicatePeriods: string[];
  unsupportedLines: number;
}

function asciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function normalizedPeriod(value: string): string | null {
  const normalized = asciiDigits(value).replace(/-/g, '/');
  const match = /^(\d{4})\/(\d{1,2})/.exec(normalized);
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? `${match[1]}/${String(month).padStart(2, '0')}` : null;
}

function journalLines(journal: JournalEntry) {
  if (journal.lineItems?.length) return journal.lineItems;
  return [{
    accountCode: journal.accountCode,
    accountName: journal.accountName,
    description: journal.description,
    debit: journal.debit,
    credit: journal.credit,
  }];
}

/** Reconciles the fixed-asset subledger to the live Hesab general-ledger model. */
export function reconcileFixedAssetDepreciation(
  assets: FixedAsset[],
  journals: JournalEntry[],
  accumulatedDepreciationAccountCode = '20199',
): FixedAssetDepreciationReconciliation {
  const code = asciiDigits(accumulatedDepreciationAccountCode.trim());
  let ledgerAccumulated = 0;
  let unsupportedLines = 0;
  let depreciationJournalCount = 0;
  let postedLedgerLineCount = 0;
  let legacyDisposalDebit = 0;
  const periodCounts = new Map<string, number>();

  for (const journal of journals) {
    if (journal.status !== 'قطعی') continue;
    const lines = journalLines(journal);
    const isDepreciation = journal.voucherType === 'استهلاک' || journal.description.includes('استهلاک');
    if (isDepreciation) {
      depreciationJournalCount += 1;
      const period = normalizedPeriod(journal.date);
      if (period) periodCounts.set(period, (periodCounts.get(period) ?? 0) + 1);
    }

    // The GL balance must include every posted movement on the control account:
    // opening entries, depreciation, disposals, and any approved corrections.
    for (const line of lines) {
      const lineCode = asciiDigits(line.accountCode.trim());
      const isControlAccount = lineCode === code;
      const isLegacyDisposalAccount = lineCode === '10602';
      if (!isControlAccount && !isLegacyDisposalAccount) continue;
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) || debit < 0 || credit < 0) {
        unsupportedLines += 1;
        continue;
      }
      if (isControlAccount) {
        ledgerAccumulated += credit - debit;
        postedLedgerLineCount += 1;
      } else {
        // Legacy disposal vouchers cleared accumulated depreciation through 10602.
        // Keep them in the net reconciliation while new vouchers use 20199.
        legacyDisposalDebit += debit - credit;
        ledgerAccumulated -= debit - credit;
      }
    }
  }

  const subledgerAccumulated = assets
    .filter((asset) => asset.status !== 'خارج از رده')
    .reduce((sum, asset) => {
      const amount = Number(asset.accumulatedDepreciation);
      return sum + (Number.isSafeInteger(amount) && amount > 0 ? amount : 0);
    }, 0);

  const duplicatePeriods = [...periodCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([period]) => period)
    .sort();

  return {
    subledgerAccumulated,
    ledgerAccumulated,
    difference: ledgerAccumulated - subledgerAccumulated,
    depreciationJournalCount,
    postedLedgerLineCount,
    legacyDisposalDebit,
    duplicatePeriods,
    unsupportedLines,
  };
}
