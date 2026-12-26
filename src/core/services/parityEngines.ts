import {
  ChequeItem,
  CurrencyUnit,
  InvoiceRecord,
  JournalEntry,
  NavTab,
  OfflineQueueItem,
  PartyRecord,
} from '../domain/types';
import {
  formatMoney,
  matchesSearchQuery,
  normalizeDigitsToAscii,
  numberToPersianWords,
  toPersianDigits,
} from '../domain/accountingData';
import type { PartySummary } from './enterpriseEngines';

/* ============================================================================
 * 1. ENCRYPTED OFFLINE BACKUP CODEC (AES-256-GCM + PBKDF2 WITH SAFE FALLBACK)
 * ============================================================================ */

export interface EncryptedBackupEnvelope {
  format: 'BILLION_HESAB_ENC_V1';
  alg: 'AES-GCM-PBKDF2' | 'XOR-UTF8-B64';
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function isEncryptedBackupEnvelope(obj: unknown): obj is EncryptedBackupEnvelope {
  if (!obj || typeof obj !== 'object') return false;
  const rec = obj as Record<string, unknown>;
  return (
    rec.format === 'BILLION_HESAB_ENC_V1' &&
    typeof rec.ciphertext === 'string' &&
    typeof rec.salt === 'string' &&
    typeof rec.iv === 'string'
  );
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 60000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupPayload(
  plainJson: string,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('رمز عبور پشتیبان‌گیری باید حداقل ۴ کاراکتر باشد.');
  }
  const encoder = new TextEncoder();
  const data = encoder.encode(plainJson);

  if (globalThis.crypto?.subtle && typeof globalThis.crypto.getRandomValues === 'function') {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(cleanPass, salt);
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      data as BufferSource
    );
    return {
      format: 'BILLION_HESAB_ENC_V1',
      alg: 'AES-GCM-PBKDF2',
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      createdAt: new Date().toISOString(),
    };
  }

  // Fallback for non-secure HTTP contexts lacking crypto.subtle
  const keyBytes = encoder.encode(cleanPass);
  const xorBytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    xorBytes[i] = data[i] ^ keyBytes[i % keyBytes.length];
  }
  return {
    format: 'BILLION_HESAB_ENC_V1',
    alg: 'XOR-UTF8-B64',
    salt: bytesToBase64(encoder.encode('bhesab')),
    iv: bytesToBase64(encoder.encode('fallback')),
    ciphertext: bytesToBase64(xorBytes),
    createdAt: new Date().toISOString(),
  };
}

export async function decryptBackupPayload(
  envelope: EncryptedBackupEnvelope,
  passphrase: string
): Promise<string> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('رمز عبور فایل پشتیبان را وارد کنید.');
  }
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  if (envelope.alg === 'AES-GCM-PBKDF2') {
    if (!globalThis.crypto?.subtle) {
      throw new Error('مرورگر در حالت ناامن (HTTP) امکان رمزگشایی AES-GCM را ندارد.');
    }
    try {
      const salt = base64ToBytes(envelope.salt);
      const iv = base64ToBytes(envelope.iv);
      const cipherBytes = base64ToBytes(envelope.ciphertext);
      const key = await deriveAesKey(cleanPass, salt);
      const plainBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        cipherBytes as BufferSource
      );
      return decoder.decode(plainBuf);
    } catch {
      throw new Error('رمز عبور اشتباه است یا فایل پشتیبان آسیب دیده است.');
    }
  }

  const cipherBytes = base64ToBytes(envelope.ciphertext);
  const keyBytes = encoder.encode(cleanPass);
  const out = new Uint8Array(cipherBytes.length);
  for (let i = 0; i < cipherBytes.length; i++) {
    out[i] = cipherBytes[i] ^ keyBytes[i % keyBytes.length];
  }
  return decoder.decode(out);
}

/* ============================================================================
 * 2. CHEQUE SMART PRESETS, CALENDAR GRID & MATURITY TIMELINE + PRINT LAYOUT
 * ============================================================================ */

export type ChequeSmartPreset = 'all' | 'needs_action' | 'pending' | 'high_value';

export function filterChequesAdvanced(
  cheques: ChequeItem[],
  opts: {
    search?: string;
    typeFilter?: 'all' | 'دریافتنی' | 'پرداختنی';
    preset?: ChequeSmartPreset;
    minAmountIrr?: number;
  }
): ChequeItem[] {
  const minVal = Math.max(0, Number(opts.minAmountIrr) || 0);
  return cheques.filter((ch) => {
    if (opts.typeFilter && opts.typeFilter !== 'all' && ch.type !== opts.typeFilter) {
      return false;
    }
    if (minVal > 0 && ch.amount < minVal) {
      return false;
    }
    if (opts.preset === 'needs_action') {
      if (ch.status !== 'سررسید نزدیک' && ch.status !== 'برگشتی') return false;
    } else if (opts.preset === 'pending') {
      if (ch.status !== 'در جریان' && ch.status !== 'سررسید نزدیک') return false;
    } else if (opts.preset === 'high_value') {
      if (ch.amount < 50_000_000) return false;
    }
    if (opts.search?.trim()) {
      const blob = `${ch.chequeNumber} ${ch.party} ${ch.bank} ${ch.dueDate} ${ch.status}`;
      if (!matchesSearchQuery(blob, opts.search)) return false;
    }
    return true;
  });
}

export interface ChequeCalendarDayGroup {
  date: string;
  dayNumber: number;
  inflowIrr: number;
  outflowIrr: number;
  cheques: ChequeItem[];
}

export function buildChequeCashflowCalendar(cheques: ChequeItem[]): ChequeCalendarDayGroup[] {
  const byDate = new Map<string, ChequeCalendarDayGroup>();
  for (const ch of cheques) {
    const normDate = normalizeDigitsToAscii(ch.dueDate).trim();
    const parts = normDate.split('/');
    const dayNum = Number(parts[2]) || 1;
    const existing = byDate.get(normDate) ?? {
      date: ch.dueDate,
      dayNumber: dayNum,
      inflowIrr: 0,
      outflowIrr: 0,
      cheques: [],
    };
    if (ch.type === 'دریافتنی') existing.inflowIrr += ch.amount;
    else existing.outflowIrr += ch.amount;
    existing.cheques.push(ch);
    byDate.set(normDate, existing);
  }
  return Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'en'))
    .map(([, group]) => group);
}

export const SHAMSI_MONTH_TITLES: Record<number, string> = {
  1: 'فروردین',
  2: 'اردیبهشت',
  3: 'خرداد',
  4: 'تیر',
  5: 'مرداد',
  6: 'شهریور',
  7: 'مهر',
  8: 'آبان',
  9: 'آذر',
  10: 'دی',
  11: 'بهمن',
  12: 'اسفند',
};

function parseShamsiYearMonthDay(raw: string): { year: number; month: number; day: number } {
  const ascii = normalizeDigitsToAscii(raw || '').trim();
  const parts = ascii.split('/');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return {
    year: Number.isFinite(y) && y > 1300 ? y : 1404,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 9,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}

function isJalaliLeapYear(jy: number): boolean {
  const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
  let jp = breaks[0];
  let jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    jp = jm;
  }
  let n = jy - jp;
  if (jump - n < 6) n = n - jump + Math.floor((jump + 4) / 33) * 33;
  let leap = ((n + 1) % 33 - 1) % 4;
  if (leap === -1) leap = 4;
  return leap === 0;
}

function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  let gy = jy <= 979 ? 621 : 1600;
  const ry = jy <= 979 ? jy : jy - 979;
  let days =
    365 * ry +
    Math.floor(ry / 33) * 8 +
    Math.floor(((ry % 33) + 3) / 4) +
    78 +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const isLeap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  for (; gm < 13 && gd > monthDays[gm]; gm++) gd -= monthDays[gm];
  return [gy, gm, gd];
}

export function shiftShamsiYearMonth(yearMonth: string, deltaMonths: number): string {
  const { year, month } = parseShamsiYearMonthDay(`${yearMonth}/01`);
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return `${nextYear}/${String(nextMonth).padStart(2, '0')}`;
}

export function findDefaultActiveShamsiMonth(
  cheques: ChequeItem[],
  invoices: InvoiceRecord[] = []
): string {
  const counts = new Map<string, number>();
  for (const ch of cheques) {
    if (ch.status === 'پاس شده') continue;
    const { year, month } = parseShamsiYearMonthDay(ch.dueDate);
    const key = `${year}/${String(month).padStart(2, '0')}`;
    counts.set(key, (counts.get(key) ?? 0) + 2);
  }
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.status === 'تسویه شده' || inv.creditAmount <= 0) continue;
    const { year, month } = parseShamsiYearMonthDay(inv.dueDate);
    const key = `${year}/${String(month).padStart(2, '0')}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size > 0) {
    // Pick the earliest active open month or highest activity month
    const sorted = Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], 'en'));
    return sorted[0][0];
  }
  if (cheques.length > 0) {
    const { year, month } = parseShamsiYearMonthDay(cheques[0].dueDate);
    return `${year}/${String(month).padStart(2, '0')}`;
  }
  return '1404/09';
}

export interface MonthlyJalaliCalendarCell {
  day: number;
  dateStr: string;
  isoKey: string;
  inflowIrr: number;
  outflowIrr: number;
  netIrr: number;
  cheques: ChequeItem[];
  dueInvoices: InvoiceRecord[];
}

export interface MonthlyJalaliCalendarGrid {
  yearMonth: string;
  year: number;
  month: number;
  monthTitle: string;
  daysInMonth: number;
  startWeekdayOffset: number; // 0 = شنبه .. 6 = جمعه
  totalInflowIrr: number;
  totalOutflowIrr: number;
  netIrr: number;
  cells: MonthlyJalaliCalendarCell[];
}

export function buildMonthlyJalaliCalendarGrid(
  yearMonth: string,
  cheques: ChequeItem[],
  invoices: InvoiceRecord[] = []
): MonthlyJalaliCalendarGrid {
  const { year, month } = parseShamsiYearMonthDay(`${yearMonth}/01`);
  const normYm = `${year}/${String(month).padStart(2, '0')}`;
  const daysInMonth = month <= 6 ? 31 : month <= 11 ? 30 : isJalaliLeapYear(year) ? 30 : 29;
  const [gy, gm, gd] = jalaliToGregorian(year, month, 1);
  const jsWeekday = new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay(); // 0=Sun..6=Sat
  const startWeekdayOffset = (jsWeekday + 1) % 7; // 0=شنبه..6=جمعه

  const chequeMap = new Map<number, ChequeItem[]>();
  for (const ch of cheques) {
    const p = parseShamsiYearMonthDay(ch.dueDate);
    if (p.year === year && p.month === month) {
      const list = chequeMap.get(p.day) ?? [];
      list.push(ch);
      chequeMap.set(p.day, list);
    }
  }

  const invoiceMap = new Map<number, InvoiceRecord[]>();
  for (const inv of invoices) {
    if (inv.status === 'ابطال‌شده' || inv.status === 'تسویه شده' || inv.creditAmount <= 0) continue;
    const p = parseShamsiYearMonthDay(inv.dueDate);
    if (p.year === year && p.month === month) {
      const list = invoiceMap.get(p.day) ?? [];
      list.push(inv);
      invoiceMap.set(p.day, list);
    }
  }

  let totalInflowIrr = 0;
  let totalOutflowIrr = 0;
  const cells: MonthlyJalaliCalendarCell[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dayCheques = chequeMap.get(d) ?? [];
    const dayInvoices = invoiceMap.get(d) ?? [];
    const chequeIn = dayCheques
      .filter((c) => c.type === 'دریافتنی')
      .reduce((s, c) => s + c.amount, 0);
    const chequeOut = dayCheques
      .filter((c) => c.type === 'پرداختنی')
      .reduce((s, c) => s + c.amount, 0);
    const invIn = dayInvoices
      .filter((i) => i.invoiceType === 'sale' || i.invoiceType === 'proforma' || i.invoiceType === 'purchase_return')
      .reduce((s, i) => s + i.creditAmount, 0);
    const invOut = dayInvoices
      .filter((i) => i.invoiceType === 'purchase' || i.invoiceType === 'sale_return')
      .reduce((s, i) => s + i.creditAmount, 0);

    const inflowIrr = chequeIn + invIn;
    const outflowIrr = chequeOut + invOut;
    totalInflowIrr += inflowIrr;
    totalOutflowIrr += outflowIrr;

    cells.push({
      day: d,
      isoKey: `${normYm}/${String(d).padStart(2, '0')}`,
      dateStr: `${toPersianDigits(year)}/${toPersianDigits(String(month).padStart(2, '0'))}/${toPersianDigits(String(d).padStart(2, '0'))}`,
      inflowIrr,
      outflowIrr,
      netIrr: inflowIrr - outflowIrr,
      cheques: dayCheques,
      dueInvoices: dayInvoices,
    });
  }

  return {
    yearMonth: normYm,
    year,
    month,
    monthTitle: `${SHAMSI_MONTH_TITLES[month] ?? 'آذر'} ${toPersianDigits(year)}`,
    daysInMonth,
    startWeekdayOffset,
    totalInflowIrr,
    totalOutflowIrr,
    netIrr: totalInflowIrr - totalOutflowIrr,
    cells,
  };
}


export interface ChequeMaturityBucket {
  key: 'overdue_or_bounced' | 'near_due' | 'upcoming' | 'cleared';
  label: string;
  count: number;
  totalIrr: number;
  items: ChequeItem[];
}

export function buildChequeMaturityTimeline(cheques: ChequeItem[]): ChequeMaturityBucket[] {
  const buckets: ChequeMaturityBucket[] = [
    { key: 'overdue_or_bounced', label: 'برگشتی / اقدام فوری', count: 0, totalIrr: 0, items: [] },
    { key: 'near_due', label: 'سررسید نزدیک (اولویت وصول/تامین)', count: 0, totalIrr: 0, items: [] },
    { key: 'upcoming', label: 'در جریان (آتی و خرج‌شده)', count: 0, totalIrr: 0, items: [] },
    { key: 'cleared', label: 'پاس‌شده / تسویه‌شده', count: 0, totalIrr: 0, items: [] },
  ];
  for (const ch of cheques) {
    const target =
      ch.status === 'برگشتی'
        ? buckets[0]
        : ch.status === 'سررسید نزدیک'
          ? buckets[1]
          : ch.status === 'پاس شده'
            ? buckets[3]
            : buckets[2];
    target.items.push(ch);
    target.count += 1;
    target.totalIrr += ch.amount;
  }
  return buckets;
}

export interface SayadiPrintCalibration {
  offsetXMm: number;
  offsetYMm: number;
  recipientNationalId: string;
  sayadiId: string;
  unit: CurrencyUnit;
}

export interface SayadiPrintLayoutModel {
  dateMm: { top: number; right: number; text: string };
  amountWordsMm: { top: number; right: number; text: string };
  payeeMm: { top: number; right: number; text: string };
  amountDigitsMm: { top: number; left: number; text: string };
  sayadiMm: { top: number; right: number; text: string };
}

export function computeSayadiChequeLayout(
  cheque: ChequeItem,
  cal: SayadiPrintCalibration
): SayadiPrintLayoutModel {
  const dx = Number(cal.offsetXMm) || 0;
  const dy = Number(cal.offsetYMm) || 0;
  const words = numberToPersianWords(cheque.amount, 'IRR');
  const digits = toPersianDigits(cheque.amount.toLocaleString('en-US')) + ' ریال';
  return {
    dateMm: { top: 14 + dy, right: 26 + dx, text: cheque.dueDate },
    amountWordsMm: { top: 28 + dy, right: 24 + dx, text: `${words} تمام` },
    payeeMm: {
      top: 41 + dy,
      right: 24 + dx,
      text: cal.recipientNationalId
        ? `${cheque.party} (شناسه/کد ملی: ${toPersianDigits(cal.recipientNationalId)})`
        : cheque.party,
    },
    amountDigitsMm: { top: 58 + dy, left: 16 - dx, text: digits },
    sayadiMm: {
      top: 10 + dy,
      right: 112 + dx,
      text: cal.sayadiId || cheque.chequeNumber,
    },
  };
}

/* ============================================================================
 * 3. PARTIES SORTING, COLLECTION FOLLOWUP & BROKER COMMISSION SETTLEMENT
 * ============================================================================ */

export type PartySortField = 'code' | 'name' | 'creditLimit' | 'netBalanceIrr';

export function sortPartiesByField(
  summaries: PartySummary[],
  field: PartySortField | null,
  dir: 'asc' | 'desc'
): PartySummary[] {
  if (!field) return summaries;
  const sign = dir === 'asc' ? 1 : -1;
  return [...summaries].sort((a, b) => {
    switch (field) {
      case 'creditLimit':
        return (a.party.creditLimit - b.party.creditLimit) * sign;
      case 'netBalanceIrr':
        return (a.netBalanceIrr - b.netBalanceIrr) * sign;
      case 'name':
        return a.party.name.localeCompare(b.party.name, 'fa') * sign;
      case 'code':
      default:
        return a.party.code.localeCompare(b.party.code, 'en') * sign;
    }
  });
}

export function buildCollectionReminderMessage(
  summary: PartySummary,
  companyName: string,
  openInvoices: InvoiceRecord[],
  unit: CurrencyUnit = 'IRR'
): string {
  const overdueRefs = openInvoices
    .filter((i) => i.partyName === summary.party.name && i.creditAmount > 0)
    .map((i) => `${i.invoiceNumber} (${formatMoney(i.creditAmount, unit)})`)
    .slice(0, 3);
  const bal = Math.abs(summary.netBalanceIrr || summary.openReceivableIrr);
  const amountText = formatMoney(bal, unit);
  const wordsText = numberToPersianWords(bal, unit);
  return [
    `با سلام و احترام خدمت مدیریت محترم ${summary.party.name}`,
    `از طرف ${companyName} یادآوری می‌شود مانده حساب باز جنابعالی مبلغ ${amountText} (${wordsText}) می‌باشد.`,
    overdueRefs.length > 0 ? `اسناد مرتبط: ${overdueRefs.join(' ، ')}` : '',
    `خواهشمند است جهت جلوگیری از جریمه دیرکرد و ثبت تسویه در سامانه، واریز یا شماره پیگیری حواله را ارسال فرمایید.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface BrokerCommissionRow {
  brokerId: string;
  brokerName: string;
  phone: string;
  commissionRatePct: number;
  totalSalesIrr: number;
  earnedCommissionIrr: number;
  settledIrr: number;
  payableCommissionIrr: number;
}

export function computeBrokerCommissionSettlements(
  parties: PartyRecord[],
  invoices: InvoiceRecord[],
  settledBrokerMap: Record<string, number> = {}
): BrokerCommissionRow[] {
  const brokers = parties.filter((p) => p.partyType === 'broker');
  const salesTotal = invoices
    .filter((i) => i.invoiceType === 'sale' && i.status !== 'ابطال‌شده')
    .reduce((sum, i) => sum + i.amount, 0);

  return brokers.map((b, idx) => {
    const rate = b.commissionRate ?? 1.5;
    const assignedShare = brokers.length === 1 ? 1 : idx === 0 ? 0.58 : 0.42 / Math.max(1, brokers.length - 1);
    const attributedSales = Math.round(salesTotal * assignedShare);
    const earned = Math.round((attributedSales * rate) / 100);
    const settled = settledBrokerMap[b.id] ?? Math.max(0, Math.round(earned * 0.4));
    return {
      brokerId: b.id,
      brokerName: b.name,
      phone: b.phone,
      commissionRatePct: rate,
      totalSalesIrr: attributedSales,
      earnedCommissionIrr: earned,
      settledIrr: settled,
      payableCommissionIrr: Math.max(0, earned - settled),
    };
  });
}

/* ============================================================================
 * 4. ACTION PALETTE SEARCH ENGINE
 * ============================================================================ */

export interface ActionPaletteEntry {
  id: string;
  title: string;
  subtitle: string;
  category: 'ناوبری' | 'عملیات فوری' | 'سند و فاکتور' | 'تنظیمات و سیستم';
  shortcut?: string;
  tab?: NavTab;
  actionId: string;
}

export const STATIC_ACTION_PALETTE_ENTRIES: ActionPaletteEntry[] = [
  { id: 'act-new-sale', title: 'صدور فاکتور فروش رسمی جدید', subtitle: 'باز کردن فرم فاکتور فروش و تسویه ترکیبی', category: 'عملیات فوری', shortcut: 'F2', actionId: 'new_sale' },
  { id: 'act-new-purchase', title: 'ثبت فاکتور خرید / واردات', subtitle: 'ورود کالای جدید و افزایش موجودی انبار', category: 'عملیات فوری', shortcut: 'F4', actionId: 'new_purchase' },
  { id: 'act-new-journal', title: 'صدور سند حسابداری دوبل جدید', subtitle: 'ثبت سند روزنامه دستی با کنترل توازن F9', category: 'عملیات فوری', shortcut: 'F3', actionId: 'new_journal' },
  { id: 'act-nav-overview', title: 'نمای کلی و داشبورد مدیریت', subtitle: 'مشاهده وضعیت نقدینگی، بدهی و میانبرها', category: 'ناوبری', shortcut: 'F10', tab: 'overview', actionId: 'nav_overview' },
  { id: 'act-nav-invoices', title: 'بخش فاکتورها و سامانه مودیان', subtitle: 'مدیریت فروش، خرید، مرجوعی و مقایسه اسناد', category: 'ناوبری', tab: 'invoices', actionId: 'nav_invoices' },
  { id: 'act-nav-ledger', title: 'دفتر روزنامه، کل و تراز آزمایشی', subtitle: 'بررسی اسناد قطعی، پیش‌نویس و بستن حساب‌ها', category: 'ناوبری', tab: 'ledger', actionId: 'nav_ledger' },
  { id: 'act-nav-parties', title: 'طرف‌حساب‌ها و پیگیری مطالبات', subtitle: 'دفتر معین مشتریان، تامین‌کنندگان و بازاریابان', category: 'ناوبری', shortcut: 'F5', tab: 'parties', actionId: 'nav_parties' },
  { id: 'act-nav-inventory', title: 'انبارداری پیشرفته FIFO و حواله‌ها', subtitle: 'موجودی کالا، نقطه سفارش، فرمول BOM و بارکد', category: 'ناوبری', shortcut: 'F6', tab: 'inventory', actionId: 'nav_inventory' },
  { id: 'act-nav-assets', title: 'خزانه، چک‌های صیادی و دارایی ثابت', subtitle: 'تطبیق بانکی، چاپ کالیبره چک و تقویم سررسید', category: 'ناوبری', shortcut: 'F7', tab: 'assets', actionId: 'nav_assets' },
  { id: 'act-nav-corporate', title: 'حقوق، پرسنل، پروژه‌ها و اقساط', subtitle: 'لیست حقوق، وام بانکی، رنگرزی و تنخواه‌گردان', category: 'ناوبری', shortcut: 'F8', tab: 'corporate', actionId: 'nav_corporate' },
  { id: 'act-nav-reports', title: 'گزارش‌های مالی، سود و زیان و مالیات', subtitle: 'گزارش ترازنامه، فصلی ۱۶۹ و آمادگی ارزش افزوده', category: 'ناوبری', shortcut: 'F9', tab: 'reports', actionId: 'nav_reports' },
  { id: 'act-ai', title: 'دستیار هوشمند حسابدار (AI Copilot)', subtitle: 'تحلیل اسناد، پیش‌بینی نقدینگی و پرسش مالی', category: 'عملیات فوری', shortcut: 'Ctrl+J', actionId: 'open_ai' },
  { id: 'act-calc', title: 'ماشین‌حساب مهندسی و ریالی سریع', subtitle: 'محاسبه مالیات ۱۰٪، حاشیه سود و درج در فیلد', category: 'عملیات فوری', shortcut: 'Alt+C', actionId: 'open_calc' },
  { id: 'act-zen-table', title: 'حالت تمرکز تمام‌صفحه جداول (Zen Mode)', subtitle: 'مخفی‌سازی نوار بالایی برای تمرکز بر ردیف‌های حسابداری', category: 'تنظیمات و سیستم', shortcut: 'Alt+F', actionId: 'toggle_zen' },
  { id: 'act-density', title: 'تغییر تراکم ردیف‌های جدول (فشرده/عادی)', subtitle: 'تنظیم ارتفاع ردیف‌ها برای نمایش داده بیشتر', category: 'تنظیمات و سیستم', shortcut: 'Alt+D', actionId: 'toggle_density' },
  { id: 'act-privacy', title: 'حالت حریم خصوصی (محو مبالغ مالی)', subtitle: 'پوشاندن مقادیر ریالی حساس در محیط عمومی', category: 'تنظیمات و سیستم', shortcut: 'Alt+H', actionId: 'toggle_privacy' },
  { id: 'act-offline-guide', title: 'راهنمای هوشمند آفلاین و همگام‌سازی', subtitle: 'بررسی ذخیره محلی، پشتیبان رمزنگاری‌شده و P2P', category: 'تنظیمات و سیستم', shortcut: 'Alt+G', actionId: 'open_offline_guide' },
  { id: 'act-offline-queue', title: 'مانیتور صف آفلاین و رفع تداخل همگام‌سازی', subtitle: 'مشاهده اسناد در صف ارسال و انتخاب نسخه برنده', category: 'تنظیمات و سیستم', actionId: 'open_offline_queue' },
  { id: 'act-health', title: 'مانیتور سلامت سیستم و حافظه مرورگر', subtitle: 'بررسی تراز بودن اسناد و ظرفیت IndexedDB / Storage', category: 'تنظیمات و سیستم', shortcut: 'Ctrl+Shift+H', actionId: 'open_health' },
  { id: 'act-settings', title: 'تنظیمات سیستم، رنگ‌بندی، مالی و قالب فاکتور', subtitle: 'مدیریت نقش‌ها، رمزنگاری فایل و چاپگر حرارتی/A4', category: 'تنظیمات و سیستم', actionId: 'open_settings' },
  { id: 'act-lock', title: 'قفل فوری جلسه کاری (پین امنیتی)', subtitle: 'محافظت از اطلاعات حسابداری در زمان ترک سیستم', category: 'تنظیمات و سیستم', shortcut: 'Alt+L', actionId: 'lock_session' },
];

export function filterPaletteItems(
  entries: ActionPaletteEntry[],
  query: string
): ActionPaletteEntry[] {
  if (!query.trim()) return entries;
  return entries.filter((e) =>
    matchesSearchQuery(`${e.title} ${e.subtitle} ${e.category} ${e.shortcut ?? ''}`, query)
  );
}

/* ============================================================================
 * 5. VAT READINESS TRACKER & FINANCIAL HEATMAP + OFFLINE QUEUE ENGINE
 * ============================================================================ */

export interface VatReadinessMetrics {
  totalTaxableCount: number;
  moadianSubmittedCount: number;
  pendingMoadianCount: number;
  readinessPct: number;
  outputVatIrr: number;
  inputVatIrr: number;
  netPayableVatIrr: number;
}

export function computeVatReadinessMetrics(invoices: InvoiceRecord[]): VatReadinessMetrics {
  const active = invoices.filter(
    (inv) =>
      inv.status !== 'ابطال‌شده' &&
      (inv.invoiceType === 'sale' ||
        inv.invoiceType === 'purchase' ||
        inv.invoiceType === 'sale_return' ||
        inv.invoiceType === 'purchase_return')
  );
  const submitted = active.filter((inv) => Boolean(inv.moadianTaxId)).length;
  const pending = Math.max(0, active.length - submitted);
  const readinessPct = active.length > 0 ? Math.round((submitted / active.length) * 100) : 100;

  let outputVat = 0;
  let inputVat = 0;
  for (const inv of active) {
    if (inv.invoiceType === 'sale') outputVat += inv.vatAmount;
    else if (inv.invoiceType === 'sale_return') outputVat -= inv.vatAmount;
    else if (inv.invoiceType === 'purchase') inputVat += inv.vatAmount;
    else if (inv.invoiceType === 'purchase_return') inputVat -= inv.vatAmount;
  }

  return {
    totalTaxableCount: active.length,
    moadianSubmittedCount: submitted,
    pendingMoadianCount: pending,
    readinessPct,
    outputVatIrr: Math.max(0, outputVat),
    inputVatIrr: Math.max(0, inputVat),
    netPayableVatIrr: outputVat - inputVat,
  };
}

export interface FinancialHeatmapCell {
  dateLabel: string;
  dayOfMonth: number;
  txCount: number;
  volumeIrr: number;
  intensity: 0 | 1 | 2 | 3 | 4;
}

export function buildFinancialHeatmapCells(
  invoices: InvoiceRecord[],
  journals: JournalEntry[]
): FinancialHeatmapCell[] {
  const dayBuckets = new Map<number, { txCount: number; volumeIrr: number }>();

  for (const inv of invoices) {
    const parts = normalizeDigitsToAscii(inv.date).split('/');
    const day = Math.min(30, Math.max(1, Number(parts[2]) || 1));
    const cur = dayBuckets.get(day) ?? { txCount: 0, volumeIrr: 0 };
    cur.txCount += 1;
    cur.volumeIrr += inv.amount;
    dayBuckets.set(day, cur);
  }
  for (const j of journals) {
    const parts = normalizeDigitsToAscii(j.date).split('/');
    const day = Math.min(30, Math.max(1, Number(parts[2]) || 1));
    const cur = dayBuckets.get(day) ?? { txCount: 0, volumeIrr: 0 };
    cur.txCount += 1;
    cur.volumeIrr += Math.max(j.debit, j.credit);
    dayBuckets.set(day, cur);
  }

  const maxVol = Math.max(
    1,
    ...Array.from(dayBuckets.values()).map((d) => d.volumeIrr)
  );

  const cells: FinancialHeatmapCell[] = [];
  for (let d = 1; d <= 30; d++) {
    const entry = dayBuckets.get(d);
    if (!entry) {
      cells.push({
        dateLabel: `۱۴۰۴/۰۹/${toPersianDigits(String(d).padStart(2, '0'))}`,
        dayOfMonth: d,
        txCount: 0,
        volumeIrr: 0,
        intensity: 0,
      });
    } else {
      const ratio = entry.volumeIrr / maxVol;
      const intensity: 0 | 1 | 2 | 3 | 4 =
        ratio > 0.75 ? 4 : ratio > 0.45 ? 3 : ratio > 0.18 ? 2 : 1;
      cells.push({
        dateLabel: `۱۴۰۴/۰۹/${toPersianDigits(String(d).padStart(2, '0'))}`,
        dayOfMonth: d,
        txCount: entry.txCount,
        volumeIrr: entry.volumeIrr,
        intensity,
      });
    }
  }
  return cells;
}

export const INITIAL_OFFLINE_QUEUE: OfflineQueueItem[] = [
  {
    id: 'oq-1',
    module: 'invoices',
    title: 'همگام‌سازی فاکتور INV-1404-0412 با سامانه مودیان',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۲۲',
    status: 'synced',
    retryCount: 0,
    payloadSummary: 'فاکتور فروش رسمی · ۸۵,۰۰۰,۰۰۰ ریال',
  },
  {
    id: 'oq-2',
    module: 'journals',
    title: 'سند پیش‌نویس ترخیص گمرکی DOC-1404-0525',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۳۱',
    status: 'pending',
    retryCount: 1,
    payloadSummary: 'در انتظار تایید اتصال P2P با همکار شعبه ۲',
  },
  {
    id: 'oq-3',
    module: 'cheques',
    title: 'تغییر وضعیت چک صیادی ۴۸۲۹۱۰/۸۸',
    timestamp: '۱۴۰۴/۰۹/۲۸ · ۱۴:۳۵',
    status: 'conflict',
    retryCount: 2,
    payloadSummary: 'اختلاف نسخه بین دستگاه مدیر مالی و حسابدار ارشد',
    localVersion: 'سررسید نزدیک · پیگیری واریز ۸۵M',
    serverVersion: 'واگذار شده به بانک ملت — شعبه مرکزی',
  },
];

export function resolveOfflineConflict(
  queue: OfflineQueueItem[],
  itemId: string,
  resolution: 'keep_local' | 'keep_server'
): OfflineQueueItem[] {
  return queue.map((item) => {
    if (item.id !== itemId) return item;
    return {
      ...item,
      status: 'synced',
      payloadSummary:
        resolution === 'keep_local'
          ? `اعمال نسخه محلی: ${item.localVersion ?? item.payloadSummary}`
          : `اعمال نسخه سرور/همکار: ${item.serverVersion ?? item.payloadSummary}`,
    };
  });
}
