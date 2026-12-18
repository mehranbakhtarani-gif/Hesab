import type { JournalEntry } from '../types';
import { normalizeDigitsToAscii } from './accountingData';

export type FundTransferPosting =
  | { ok: true; lines: NonNullable<JournalEntry['lineItems']> }
  | { ok: false; message: string };

/** Builds a two-sided ledger posting from account labels such as "صندوق (۱۰۱۰۱)". */
export function buildFundTransferLines(
  fromAccountLabel: string,
  toAccountLabel: string,
  amountIrr: number,
  note: string
): FundTransferPosting {
  if (!Number.isFinite(amountIrr) || amountIrr <= 0) {
    return { ok: false, message: 'مبلغ انتقال باید عددی مثبت و معتبر باشد.' };
  }

  const parseAccount = (label: string) => {
    const normalized = normalizeDigitsToAscii(label.trim());
    const match = normalized.match(/^(.*?)\s*\((\d+)\)\s*$/);
    if (!match || !match[1].trim()) return null;
    return { code: match[2], name: match[1].trim() };
  };
  const source = parseAccount(fromAccountLabel);
  const destination = parseAccount(toAccountLabel);

  if (!source || !destination) {
    return { ok: false, message: 'کد حساب مبدأ یا مقصد از انتخاب حساب قابل تشخیص نیست.' };
  }
  if (source.code === destination.code) {
    return { ok: false, message: 'حساب مبدأ و مقصد انتقال باید متفاوت باشند.' };
  }

  const description = note.trim() || 'انتقال وجه بین‌حسابی';
  return {
    ok: true,
    lines: [
      { accountCode: destination.code, accountName: destination.name, description: `بدهکار بابت انتقال وجه: ${description}`, debit: amountIrr, credit: 0 },
      { accountCode: source.code, accountName: source.name, description: `بستانکار بابت انتقال وجه: ${description}`, debit: 0, credit: amountIrr },
    ],
  };
}
