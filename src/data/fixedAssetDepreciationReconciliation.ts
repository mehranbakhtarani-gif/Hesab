import type { FixedAsset, JournalEntry } from '../types';
import type { FixedAssetAccountMapping } from './workspaceRepository';

export interface DepreciationPeriodCheck {
  period: string;
  journalId: string;
  reversalJournalId: string;
  status: 'posted' | 'reversed' | 'missing_reversal' | 'invalid_reversal';
  amount: number;
}

export interface FixedAssetDepreciationReconciliation {
  subledgerAccumulated: number;
  ledgerAccumulated: number;
  difference: number;
  periods: DepreciationPeriodCheck[];
  orphanReversals: string[];
  unsupportedLines: number;
}

function asciiDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function amountOf(value: string): number | null {
  const normalized = asciiDigits(value).replace(/[٬,،\s]/g, '').replace(/[−–]/g, '-');
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) ? Math.abs(parsed) : null;
}

function accountNet(journals: JournalEntry[], accountCode: string): { net: number; unsupported: number } {
  const code = asciiDigits(accountCode.trim());
  let net = 0;
  let unsupported = 0;
  for (const journal of journals) {
    if (journal.status !== 'posted') continue;
    for (const line of journal.lines) {
      if (asciiDigits(line.accountCode.trim()) !== code) continue;
      const amount = amountOf(String(line.amount));
      if (amount === null) {
        unsupported += 1;
        continue;
      }
      net += line.side === 'BD' ? amount : -amount;
    }
  }
  return { net, unsupported };
}

function reversalMatches(original: JournalEntry, reversal: JournalEntry): boolean {
  if (original.lines.length !== reversal.lines.length) return false;
  const expected = original.lines.map((line) => {
    const amount = amountOf(String(line.amount));
    return amount === null ? null : [
      asciiDigits(line.accountCode.trim()),
      line.side === 'BD' ? 'BS' : 'BD',
      amount,
    ].join('|');
  }).sort();
  const actual = reversal.lines.map((line) => {
    const amount = amountOf(String(line.amount));
    return amount === null ? null : [
      asciiDigits(line.accountCode.trim()),
      line.side,
      amount,
    ].join('|');
  }).sort();
  return expected.every((item, index) => item !== null && item === actual[index]);
}

export function reconcileFixedAssetDepreciation(
  assets: FixedAsset[],
  journals: JournalEntry[],
  mapping: FixedAssetAccountMapping,
): FixedAssetDepreciationReconciliation {
  const posted = journals.filter((journal) => journal.status === 'posted');
  const accumulated = accountNet(posted, mapping.accumulatedDepreciation.code);
  const subledgerAccumulated = assets
    .filter((asset) => !asset.disposedAt && asset.statusLabel !== 'واگذار شده')
    .reduce((sum, asset) => sum + (asset.accumulatedDepreciation ?? Math.max(0, asset.cost - asset.nbv)), 0);
  const depreciationJournals = posted
    .map((journal) => ({ journal, match: journal.id.match(/^FA-DEP-(\d{4})-(\d{2})$/) }))
    .filter((item): item is { journal: JournalEntry; match: RegExpMatchArray } => Boolean(item.match));
  const reversalJournals = new Map(posted
    .filter((journal) => /^FA-DEP-REV-\d{4}-\d{2}$/.test(journal.id))
    .map((journal) => [journal.id.replace('FA-DEP-REV-', ''), journal]));
  const periods: DepreciationPeriodCheck[] = depreciationJournals.map(({ journal, match }) => {
    const period = `${match[1]}-${match[2]}`;
    const reversalJournalId = `FA-DEP-REV-${period}`;
    const reversal = reversalJournals.get(period);
    const amount = journal.lines
      .filter((line) => asciiDigits(line.accountCode.trim()) === asciiDigits(mapping.accumulatedDepreciation.code.trim()) && line.side === 'BS')
      .reduce((sum, line) => sum + (amountOf(String(line.amount)) ?? 0), 0);
    return {
      period,
      journalId: journal.id,
      reversalJournalId,
      amount,
      status: !reversal ? 'posted' : reversalMatches(journal, reversal) ? 'reversed' : 'invalid_reversal',
    };
  });
  const knownPeriods = new Set(depreciationJournals.map(({ match }) => `${match[1]}-${match[2]}`));
  const orphanReversals = [...reversalJournals.keys()].filter((period) => !knownPeriods.has(period)).map((period) => `FA-DEP-REV-${period}`);
  const unsupportedLines = accumulated.unsupported;
  const ledgerAccumulated = accumulated.net === 0 ? 0 : -accumulated.net;
  return {
    subledgerAccumulated,
    ledgerAccumulated,
    difference: ledgerAccumulated - subledgerAccumulated,
    periods,
    orphanReversals,
    unsupportedLines,
  };
}
