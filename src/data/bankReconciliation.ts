import type { JournalEntry, TrialBalanceRow } from '../types';
import { normalizeDigitsToAscii } from './accountingData';

export type BankMatchConfidence = 'exact_ref_amount' | 'exact_date_amount' | 'similar_near_date' | 'ambiguous' | 'unmatched';
export type BankReviewStatus = 'pending_review' | 'confirmed' | 'rejected' | 'adjusted';

export interface BankStatementLine {
  id: string;
  rowIndex: number;
  date: string;
  description: string;
  referenceNumber?: string;
  depositIrr: number;
  withdrawalIrr: number;
  reportedBalanceIrr?: number;
}
export interface BookBankLine {
  lineKey: string;
  voucherId: string;
  voucherNumber: string;
  date: string;
  description: string;
  referenceId?: string;
  debitIrr: number;
  creditIrr: number;
}
export interface BankMatchCandidate {
  lineKey: string;
  voucherId: string;
  voucherNumber: string;
  date: string;
  description: string;
  amountIrr: number;
  dateDiffDays: number;
  score: number;
  reason: string;
}
export interface ReconciledBankRow {
  statementLine: BankStatementLine;
  confidence: BankMatchConfidence;
  suggestedMatch?: BankMatchCandidate;
  alternativeCandidates: BankMatchCandidate[];
  isDuplicateInStatement: boolean;
  duplicateOfRowIds: string[];
  reviewStatus: BankReviewStatus;
  linkedVoucherId?: string;
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}
export interface BankReconciliationSummary {
  bankAccountCode: string;
  statementLineCount: number;
  bookLineCount: number;
  matchedAutoCount: number;
  ambiguousCount: number;
  unmatchedBankCount: number;
  unmatchedBookCount: number;
  duplicateStatementCount: number;
  confirmedCount: number;
  pendingReviewCount: number;
  bookEndingBalanceIrr: number | null;
  statementNetMovementIrr: number;
  statementEndingBalanceIrr: number | null;
  bankVsBookDifferenceIrr: number | null;
  unmatchedBankNetIrr: number;
  unmatchedBookNetIrr: number;
  isFullyReviewed: boolean;
}
export interface BankReconciliationReport {
  sessionId: string;
  createdAt: string;
  bankAccountCode: string;
  rows: ReconciledBankRow[];
  unmatchedBookLines: BookBankLine[];
  summary: BankReconciliationSummary;
}
export interface ReconciliationDecision {
  statementRowId: string;
  reviewStatus: BankReviewStatus;
  linkedVoucherId?: string;
  reviewedBy: string;
  reviewedAt: string;
  reviewNote?: string;
}

const cleanDate = (raw: string) => normalizeDigitsToAscii(raw).trim().replace(/[.-]/g, '/').replace(/\/(\d)\//g, '/0$1/').replace(/\/(\d)$/g, '/0$1');
const dayIndexCache = new Map<string, number | null>();
const dayIndex = (raw: string): number | null => {
  const normalized = cleanDate(raw);
  if (dayIndexCache.has(normalized)) return dayIndexCache.get(normalized) ?? null;
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized);
  if (!match) { dayIndexCache.set(normalized, null); return null; }
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if (year < 1200 || year > 1600 || month < 1 || month > 12 || day < 1 || day > 31) {
    dayIndexCache.set(normalized, null); return null;
  }
  // Use the runtime's Persian calendar implementation so leap years and the
  // actual Esfand length are respected; a 365/366-day approximation can turn
  // invalid dates into valid matches and mis-score year-boundary candidates.
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC',
    });
  } catch {
    dayIndexCache.set(normalized, null); return null;
  }
  const start = Math.floor(Date.UTC(year + 621, 0, 1) / 86_400_000);
  const end = Math.floor(Date.UTC(year + 623, 0, 1) / 86_400_000);
  let low = start, high = end - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const parts = formatter.formatToParts(new Date(mid * 86_400_000));
    const actual = {
      year: Number(parts.find((part) => part.type === 'year')?.value),
      month: Number(parts.find((part) => part.type === 'month')?.value),
      day: Number(parts.find((part) => part.type === 'day')?.value),
    };
    const comparison = actual.year - year || actual.month - month || actual.day - day;
    if (comparison === 0) { dayIndexCache.set(normalized, mid); return mid; }
    if (comparison < 0) low = mid + 1;
    else high = mid - 1;
  }
  dayIndexCache.set(normalized, null);
  return null;
};
const parseDate = (raw: string): [number, number, number] | null => {
  const m = cleanDate(raw).match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m || dayIndex(raw) === null) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};
const dayDiff = (a: string, b: string): number => {
  const x = dayIndex(a), y = dayIndex(b);
  return x === null || y === null ? 999 : Math.abs(x - y);
};
const parseAmount = (v: unknown): number | null => {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? v : null;
  const normalized = normalizeDigitsToAscii(String(v)).trim();
  if (!normalized) return 0;
  if (!/^[\d,٬\s]+$/.test(normalized)) return null;
  const digits = normalized.replace(/[,٬\s]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits); return Number.isSafeInteger(n) ? n : null;
};
const amount = (v: unknown): number => parseAmount(v) ?? 0;
const split = (line: string): string[] => {
  const out: string[] = []; let value = ''; let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if ((ch === ',' || ch === ';' || ch === '\t') && !quoted) { out.push(value.trim()); value = ''; }
    else value += ch;
  }
  out.push(value.trim()); return out;
};

export function parseBankStatementInput(rawText: string): BankStatementLine[] {
  const raw = rawText.trim(); if (!raw) return [];
  if (raw.startsWith('[') || raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      const records = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === 'object' && Array.isArray((parsed as {rows?: unknown[]}).rows) ? (parsed as {rows: unknown[]}).rows : []);
      return records.flatMap((item, index) => {
        if (!item || typeof item !== 'object') return [];
        const r = item as Record<string, unknown>;
        const date = cleanDate(String(r.date ?? r.Date ?? ''));
        const depositIrr = parseAmount(r.depositIrr ?? r.deposit ?? r.credit ?? r.inflow);
        const withdrawalIrr = parseAmount(r.withdrawalIrr ?? r.withdrawal ?? r.debit ?? r.outflow);
        if (!parseDate(date) || depositIrr === null || withdrawalIrr === null || (!depositIrr && !withdrawalIrr)) return [];
        const balanceRaw = r.balanceIrr ?? r.balance;
        const reportedBalanceIrr = balanceRaw == null ? undefined : parseAmount(balanceRaw);
        if (reportedBalanceIrr === null) return [];
        return [{ id: String(r.id ?? `bank-${index + 1}`), rowIndex: index + 1, date, description: String(r.description ?? r.desc ?? 'گردش بانکی').trim(), referenceNumber: String(r.referenceNumber ?? r.ref ?? '').trim() || undefined, depositIrr, withdrawalIrr, reportedBalanceIrr }];
      });
    } catch { return []; }
  }
  return raw.split(/\r?\n/).flatMap((line, index) => {
    const cols = split(line); const date = cleanDate(cols[0] ?? '');
    if (![4, 5, 6].includes(cols.length) || !parseDate(date)) return [];
    const depositIrr = parseAmount(cols[2]), withdrawalIrr = parseAmount(cols[3]);
    if (depositIrr === null || withdrawalIrr === null || (!depositIrr && !withdrawalIrr)) return [];
    const balance = cols.length >= 6 ? parseAmount(cols[4]) : undefined;
    if (balance === null) return [];
    const ref = cols.length >= 6 ? cols[5] : cols[4];
    return [{ id: `bank-${index + 1}`, rowIndex: index + 1, date, description: cols[1] || 'گردش بانکی', referenceNumber: ref && /^[\p{L}\p{N}_-]{3,}$/u.test(ref) ? normalizeDigitsToAscii(ref) : undefined, depositIrr, withdrawalIrr, reportedBalanceIrr: balance }];
  });
}

export function buildBookBankLines(entries: JournalEntry[], bankAccountCode: string): BookBankLine[] {
  return entries.filter(e => e.status === 'قطعی' && e.accountCode === bankAccountCode && (e.debit > 0 || e.credit > 0)).map(e => ({
    lineKey: e.id, voucherId: e.id, voucherNumber: e.docNumber, date: cleanDate(e.date), description: e.description,
    referenceId: e.reference, debitIrr: amount(e.debit), creditIrr: amount(e.credit),
  }));
}

export function reconcileBankStatement(params: {
  statementLines: BankStatementLine[];
  bookLines: BookBankLine[];
  bankAccountCode: string;
  trialBalance?: TrialBalanceRow[];
  sessionId?: string;
  createdAt?: string;
  toleranceIrr?: number;
  maxDateDiffDays?: number;
}): BankReconciliationReport {
  const tolerance = Math.max(0, params.toleranceIrr ?? 0);
  const maxDays = Math.max(0, params.maxDateDiffDays ?? 3);
  const usedBook = new Set<string>();
  const seen = new Map<string, string>();
  let matchedAutoCount = 0, ambiguousCount = 0, unmatchedBankCount = 0, duplicateStatementCount = 0;
  let unmatchedBankNetIrr = 0;
  const rows = params.statementLines.map(line => {
    const key = [line.date, line.depositIrr, line.withdrawalIrr, line.referenceNumber ?? ''].join('|');
    const duplicateOf = seen.get(key);
    if (!duplicateOf) seen.set(key, line.id);
    const isDuplicateInStatement = Boolean(duplicateOf);
    if (isDuplicateInStatement) duplicateStatementCount++;
    const directionAmount = line.depositIrr > 0 ? line.depositIrr : line.withdrawalIrr;
    const candidates = params.bookLines.filter(book => !usedBook.has(book.lineKey)).map(book => {
      const bookAmount = line.depositIrr > 0 ? book.debitIrr : book.creditIrr;
      const diff = dayDiff(line.date, book.date);
      const exactAmount = Math.abs(bookAmount - directionAmount) <= tolerance;
      const refMatch = Boolean(line.referenceNumber && book.referenceId && normalizeDigitsToAscii(line.referenceNumber) === normalizeDigitsToAscii(book.referenceId));
      const score = !exactAmount ? 0 : refMatch ? 100 : diff === 0 ? 95 : diff <= maxDays ? Math.max(60, 90 - diff * 8) : 0;
      return { book, amountIrr: bookAmount, dateDiffDays: diff, score, reason: refMatch ? 'شماره مرجع و مبلغ یکسان' : diff === 0 ? 'مبلغ و تاریخ یکسان' : 'مبلغ یکسان و تاریخ نزدیک' };
    }).filter(x => x.score > 0).sort((a,b) => b.score - a.score);
    const best = candidates[0];
    const ambiguous = Boolean(best && candidates.length > 1 && candidates[1].score === best.score);
    const confidence: BankMatchConfidence = !best ? 'unmatched' : ambiguous ? 'ambiguous' : best.score === 100 ? 'exact_ref_amount' : best.score === 95 ? 'exact_date_amount' : 'similar_near_date';
    if (isDuplicateInStatement) { /* Duplicate rows never reserve or auto-link a book line. */ }
    else if (best && !ambiguous) { usedBook.add(best.book.lineKey); matchedAutoCount++; }
    else if (ambiguous) ambiguousCount++;
    else { unmatchedBankCount++; unmatchedBankNetIrr += line.depositIrr - line.withdrawalIrr; }
    return {
      statementLine: line, confidence, suggestedMatch: best && !isDuplicateInStatement ? { lineKey: best.book.lineKey, voucherId: best.book.voucherId, voucherNumber: best.book.voucherNumber, date: best.book.date, description: best.book.description, amountIrr: best.amountIrr, dateDiffDays: best.dateDiffDays, score: best.score, reason: best.reason } : undefined,
      alternativeCandidates: candidates.slice(ambiguous ? 0 : 1, 5).map(x => ({ lineKey: x.book.lineKey, voucherId: x.book.voucherId, voucherNumber: x.book.voucherNumber, date: x.book.date, description: x.book.description, amountIrr: x.amountIrr, dateDiffDays: x.dateDiffDays, score: x.score, reason: x.reason })),
      isDuplicateInStatement, duplicateOfRowIds: duplicateOf ? [duplicateOf] : [], reviewStatus: 'pending_review' as const,
    };
  });
  const unmatchedBookLines = params.bookLines.filter(x => !usedBook.has(x.lineKey));
  const trialBalanceRows = params.trialBalance?.filter(x => x.code === params.bankAccountCode) ?? [];
  const bookEndingBalanceIrr = params.trialBalance ? trialBalanceRows.reduce((s,x)=>s+x.closingDebit-x.closingCredit,0) : null;
  const statementNetMovementIrr = params.statementLines.reduce((s,x)=>s+x.depositIrr-x.withdrawalIrr,0);
  const statementEndingBalanceIrr = [...params.statementLines].reverse().find(x=>x.reportedBalanceIrr !== undefined)?.reportedBalanceIrr ?? null;
  const unmatchedBookNetIrr = unmatchedBookLines.reduce((s,x)=>s+x.debitIrr-x.creditIrr,0);
  const confirmedCount = 0;
  return {
    sessionId: params.sessionId ?? `bank-recon-${Date.now()}`, createdAt: params.createdAt ?? new Date().toISOString(), bankAccountCode: params.bankAccountCode, rows, unmatchedBookLines,
    summary: {
      bankAccountCode: params.bankAccountCode, statementLineCount: rows.length, bookLineCount: params.bookLines.length, matchedAutoCount, ambiguousCount, unmatchedBankCount, unmatchedBookCount: unmatchedBookLines.length, duplicateStatementCount, confirmedCount, pendingReviewCount: rows.length,
      bookEndingBalanceIrr, statementNetMovementIrr, statementEndingBalanceIrr, bankVsBookDifferenceIrr: statementEndingBalanceIrr === null || bookEndingBalanceIrr === null ? null : statementEndingBalanceIrr - bookEndingBalanceIrr,
      unmatchedBankNetIrr, unmatchedBookNetIrr, isFullyReviewed: false,
    },
  };
}

export function applyReconciliationDecision(report: BankReconciliationReport, decision: ReconciliationDecision): BankReconciliationReport {
  if (!decision.reviewedBy.trim() || !decision.reviewedAt.trim()) throw new Error('نام بازبین و زمان بررسی الزامی است.');
  const target = report.rows.find(row => row.statementLine.id === decision.statementRowId);
  if (!target) throw new Error('ردیف گردش بانکی پیدا نشد.');
  if (decision.reviewStatus === 'confirmed' && !decision.linkedVoucherId) throw new Error('برای تأیید تطبیق، سند حسابداری باید انتخاب شود.');
  if (decision.reviewStatus === 'confirmed') {
    const allowed = [target.suggestedMatch, ...target.alternativeCandidates].some(candidate => candidate?.voucherId === decision.linkedVoucherId);
    if (!allowed) throw new Error('سند انتخاب‌شده جزو گزینه‌های تطبیق این گردش نیست.');
    if (report.rows.some(row => row.statementLine.id !== decision.statementRowId && row.reviewStatus === 'confirmed' && row.linkedVoucherId === decision.linkedVoucherId)) throw new Error('این سند قبلاً به گردش دیگری تخصیص یافته است.');
  }
  const rows = report.rows.map(row => row.statementLine.id === decision.statementRowId ? { ...row, reviewStatus: decision.reviewStatus, linkedVoucherId: decision.linkedVoucherId, reviewNote: decision.reviewNote, reviewedBy: decision.reviewedBy, reviewedAt: decision.reviewedAt } : row);
  const confirmedCount = rows.filter(x => x.reviewStatus === 'confirmed').length;
  const pendingReviewCount = rows.filter(x => x.reviewStatus === 'pending_review').length;
  return { ...report, rows, summary: { ...report.summary, confirmedCount, pendingReviewCount, isFullyReviewed: pendingReviewCount === 0 } };
}
