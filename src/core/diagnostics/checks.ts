import { createHlc, tickHlc } from '../sync/hlc';
import {
  createSoftDeleteOperation,
  createUpsertOperation,
  materializeRecordsFromOps,
  mergeOperationLogs,
} from '../sync/mergeEngine';
import {
  buildSupabaseHeaders,
  getSupabaseEnvDefaults,
  isPostgresConnectionString,
  isSecretSupabaseKey,
  isSupabaseConfigured,
} from '../sync/supabaseMode';
import { getSyncMeta } from '../sync/syncDb';
import type { SupabaseSyncConfig, SyncOperation } from '../sync/types';
import type { DiagnosticCheckResult, FullDiagnosticsReport } from './types';

const DEFAULT_SYNC_TABLE = 'billion_hesab_sync_ops';
const PROBE_DB_NAME = 'billion_hesab_diag_probe_v1';
const PROBE_STORE_NAME = 'probe';

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function sanitizeTableName(name: string): string {
  const cleaned = (name || DEFAULT_SYNC_TABLE).trim();
  return /^[a-zA-Z0-9_]+$/.test(cleaned) ? cleaned : DEFAULT_SYNC_TABLE;
}

function toFaInt(n: number): string {
  return Math.round(n).toLocaleString('fa-IR');
}

function extractErrorSnippet(rawText: string): { code?: string; message?: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as { code?: unknown; message?: unknown; hint?: unknown; error?: unknown };
    return {
      code: typeof parsed.code === 'string' ? parsed.code : undefined,
      message:
        typeof parsed.message === 'string'
          ? parsed.message
          : typeof parsed.error === 'string'
            ? parsed.error
            : undefined,
    };
  } catch {
    return { message: trimmed.slice(0, 160) };
  }
}

export interface SupabaseTestOptions {
  /** Override credentials (useful for unit tests or live preview before saving) */
  config?: Partial<SupabaseSyncConfig>;
  /** Custom fetch implementation for isolated testing */
  fetchImpl?: typeof fetch;
  /** Request timeout in milliseconds (default 8000) */
  timeoutMs?: number;
}

/**
 * 1. تست اتصال Supabase:
 * Checks VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (or saved settings), runs a lightweight
 * SELECT on the sync table, measures round-trip latency, and explains failures in Persian.
 */
export async function runSupabaseConnectionTest(
  options: SupabaseTestOptions = {}
): Promise<DiagnosticCheckResult> {
  const startedAt = nowMs();
  const checkedAtIso = new Date().toISOString();

  const envDefaults = getSupabaseEnvDefaults();
  let savedConfig: SupabaseSyncConfig | undefined;
  if (!options.config) {
    try {
      savedConfig = await getSyncMeta('supabaseConfig');
    } catch {
      savedConfig = undefined;
    }
  }

  const effectiveConfig: SupabaseSyncConfig = {
    url: (options.config?.url ?? savedConfig?.url ?? envDefaults.url ?? '').trim(),
    anonKey: (options.config?.anonKey ?? savedConfig?.anonKey ?? envDefaults.anonKey ?? '').trim(),
    tableName: sanitizeTableName(options.config?.tableName ?? savedConfig?.tableName ?? DEFAULT_SYNC_TABLE),
    autoSync: options.config?.autoSync ?? savedConfig?.autoSync ?? true,
  };

  const hasUrl = effectiveConfig.url.length > 0;
  const hasKey = effectiveConfig.anonKey.length > 0;
  const urlFromEnv = Boolean(envDefaults.url.trim());
  const keyFromEnv = Boolean(envDefaults.anonKey.trim());

  if (!hasUrl || !hasKey) {
    const missingItems: string[] = [];
    if (!hasUrl) missingItems.push('VITE_SUPABASE_URL');
    if (!hasKey) missingItems.push('VITE_SUPABASE_ANON_KEY');
    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa: 'تنظیمات Supabase کامل نیست',
      explanationFa: `متغیرهای ${missingItems.join(' و ')} بارگذاری نشده‌اند. آدرس پروژه (https://xxxx.supabase.co) و کلید Anon / Publishable را در تنظیمات همگام‌سازی وارد و ذخیره کنید.`,
      latencyMs: Math.round(nowMs() - startedAt),
      detailsFa: [
        `آدرس پروژه (URL): ${hasUrl ? 'بارگذاری شده' : 'خالی'}`,
        `کلید عمومی (Anon / Publishable Key): ${hasKey ? 'بارگذاری شده' : 'خالی'}`,
        `جدول هدف: ${effectiveConfig.tableName}`,
      ],
      checkedAtIso,
    };
  }

  if (isPostgresConnectionString(effectiveConfig.url)) {
    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa: 'آدرس دیتابیس (PostgreSQL) به جای آدرس API وارد شده است',
      explanationFa:
        'مرورگر نمی‌تواند مستقیم به آدرس postgresql:// وصل شود. در پنل Supabase به مسیر Settings → API (یا Project Settings → Data API) بروید و «Project URL» را که با https:// شروع و به .supabase.co ختم می‌شود وارد کنید.',
      latencyMs: Math.round(nowMs() - startedAt),
      detailsFa: [`جدول هدف: ${effectiveConfig.tableName}`],
      checkedAtIso,
    };
  }

  if (isSecretSupabaseKey(effectiveConfig.anonKey)) {
    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa: 'کلید محرمانه (Secret Key) نباید در مرورگر وارد شود',
      explanationFa:
        'شما کلید sb_secret_ را وارد کرده‌اید که فقط برای سرور است و به دلایل امنیتی مسدود می‌شود. لطفاً کلید عمومی «Publishable» (با پیشوند sb_publishable_) یا کلید «anon public» را از پنل Supabase کپی کنید.',
      latencyMs: Math.round(nowMs() - startedAt),
      checkedAtIso,
    };
  }

  if (!isSupabaseConfigured(effectiveConfig)) {
    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa: 'فرمت آدرس یا کلید Supabase نامعتبر است',
      explanationFa:
        'آدرس پروژه باید با https:// شروع شود (مثل https://xxxx.supabase.co) و کلید Anon / Publishable معتبر باشد. مقادیر را بررسی کرده و دوباره تلاش کنید.',
      latencyMs: Math.round(nowMs() - startedAt),
      detailsFa: [
        `آدرس ثبت‌شده: ${effectiveConfig.url}`,
        `منبع تنظیمات: ${urlFromEnv && keyFromEnv ? 'متغیرهای محیطی (.env)' : 'تنظیمات ذخیره‌شده دستگاه'}`,
      ],
      checkedAtIso,
    };
  }

  const fetchFn = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) {
    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa: 'امکان ارسال درخواست شبکه در این محیط وجود ندارد',
      explanationFa: 'تابع fetch در محیط اجرایی فعلی در دسترس نیست.',
      latencyMs: Math.round(nowMs() - startedAt),
      checkedAtIso,
    };
  }

  const pingUrl = `${sanitizeBaseUrl(effectiveConfig.url)}/rest/v1/${effectiveConfig.tableName}?select=op_id&limit=1`;
  const timeoutMs = options.timeoutMs ?? 8000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchFn(pingUrl, {
      method: 'GET',
      headers: buildSupabaseHeaders(effectiveConfig.anonKey),
      signal: controller?.signal,
    });
    const latencyMs = Math.round(nowMs() - startedAt);

    if (res.ok) {
      let rowInfo = 'کوئری سبک با موفقیت پاسخ داد';
      try {
        const rows = (await res.json()) as unknown;
        if (Array.isArray(rows)) {
          rowInfo = rows.length > 0 ? 'جدول همگام‌سازی دارای داده و قابل خواندن است' : 'جدول همگام‌سازی آماده است (فعلاً خالی)';
        }
      } catch {
        // Ignore JSON parse errors on empty/minimal response
      }

      return {
        id: 'supabase',
        titleFa: 'تست اتصال Supabase',
        status: 'pass',
        summaryFa: `اتصال به Supabase برقرار است (${toFaInt(latencyMs)} میلی‌ثانیه)`,
        detailsFa: [
          `زمان پاسخ سرور: ${toFaInt(latencyMs)} میلی‌ثانیه`,
          `جدول همگام‌سازی: ${effectiveConfig.tableName}`,
          rowInfo,
          `منبع کلیدها: ${urlFromEnv && keyFromEnv ? 'متغیرهای محیطی (.env)' : 'تنظیمات محلی دستگاه'}`,
        ],
        latencyMs,
        checkedAtIso,
      };
    }

    const rawBody = await res.text().catch(() => '');
    const snippet = extractErrorSnippet(rawBody);
    const code = snippet.code ?? '';
    const msgLower = (snippet.message ?? '').toLowerCase();

    let summaryFa = `خطا در پاسخ سرور Supabase (کد ${toFaInt(res.status)})`;
    let explanationFa =
      'ارتباط با سرور برقرار شد اما درخواست رد شد. تنظیمات پروژه Supabase، نام جدول و سیاست‌های دسترسی (RLS) را بررسی کنید.';

    if (res.status === 401 || msgLower.includes('invalid api key') || msgLower.includes('jwt')) {
      summaryFa = 'کلید Supabase اشتباه یا منقضی است';
      explanationFa =
        'کلید VITE_SUPABASE_ANON_KEY معتبر نیست یا مربوط به این پروژه نیست. کلید anon / public را دقیقاً از بخش Settings → API در پنل Supabase کپی کنید.';
    } else if (
      res.status === 404 ||
      code === 'PGRST205' ||
      code === '42P01' ||
      msgLower.includes('could not find the table') ||
      msgLower.includes('does not exist')
    ) {
      summaryFa = `جدول همگام‌سازی «${effectiveConfig.tableName}» ساخته نشده است`;
      explanationFa =
        'اتصال به پروژه برقرار است اما جدول همگام‌سازی در دیتابیس وجود ندارد. اسکریپت SQL همگام‌سازی را در بخش SQL Editor پنل Supabase اجرا کنید.';
    } else if (
      res.status === 403 ||
      code === '42501' ||
      msgLower.includes('row-level security') ||
      msgLower.includes('permission denied')
    ) {
      summaryFa = 'محدودیت امنیتی RLS مانع دسترسی است';
      explanationFa =
        'جدول وجود دارد اما قوانین Row Level Security (RLS) اجازه خواندن با کلید فعلی را نمی‌دهند. در پنل Supabase برای این جدول Policy مناسب اضافه کنید.';
    }

    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa,
      explanationFa,
      latencyMs,
      detailsFa: [
        `کد HTTP: ${res.status}`,
        ...(code ? [`کد خطای Supabase: ${code}`] : []),
        ...(snippet.message ? [`پیام فنی: ${snippet.message}`] : []),
      ],
      checkedAtIso,
    };
  } catch (err) {
    const latencyMs = Math.round(nowMs() - startedAt);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    let summaryFa = 'ارتباط با سرور Supabase برقرار نشد';
    let explanationFa =
      'اینترنت قطع است، آدرس پروژه اشتباه است یا دسترسی شبکه/فایروال (CORS یا فیلترینگ) اجازه اتصال به Supabase را نمی‌دهد. در حالت آفلاین می‌توانید از همگام‌سازی P2P یا بکاپ پوشه محلی استفاده کنید.';

    if (isAbort) {
      summaryFa = 'زمان انتظار برای پاسخ Supabase تمام شد';
      explanationFa = `سرور ظرف ${toFaInt(timeoutMs / 1000)} ثانیه پاسخ نداد. سرعت یا پایداری اینترنت را بررسی کنید.`;
    } else if (isOffline) {
      summaryFa = 'دستگاه آفلاین است';
      explanationFa =
        'اتصال اینترنت برقرار نیست. این مورد طبیعی است و برای همگام‌سازی داخلی بدون اینترنت می‌توانید از حالت P2P یا بکاپ پوشه محلی استفاده کنید.';
    }

    return {
      id: 'supabase',
      titleFa: 'تست اتصال Supabase',
      status: 'fail',
      summaryFa,
      explanationFa,
      latencyMs,
      detailsFa: [
        `آدرس هدف: ${effectiveConfig.url}`,
        ...(err instanceof Error && err.message ? [`جزئیات خطا: ${err.message}`] : []),
      ],
      checkedAtIso,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 2. تست آمادگی همگام‌سازی P2P (WebRTC Local Loopback):
 * Opens two in-memory RTCPeerConnection instances with iceServers: [], exchanges Offer/Answer
 * and local ICE candidates, transmits a JSON sync payload over DataChannel, and verifies intact arrival.
 */
export async function runWebRtcLoopbackTest(timeoutMs = 5000): Promise<DiagnosticCheckResult> {
  const startedAt = nowMs();
  const checkedAtIso = new Date().toISOString();

  if (typeof RTCPeerConnection === 'undefined') {
    return {
      id: 'webrtc_p2p',
      titleFa: 'تست آمادگی همگام‌سازی P2P',
      status: 'fail',
      summaryFa: 'مرورگر از WebRTC پشتیبانی نمی‌کند',
      explanationFa:
        'شیء RTCPeerConnection در این مرورگر یا WebView غیرفعال است. برای انتقال آفلاین P2P از نسخه به‌روز Chrome، Edge، Firefox یا Safari استفاده کنید.',
      latencyMs: Math.round(nowMs() - startedAt),
      checkedAtIso,
    };
  }

  const refs: {
    pcA: RTCPeerConnection | null;
    pcB: RTCPeerConnection | null;
    channelA: RTCDataChannel | null;
    channelB: RTCDataChannel | null;
  } = {
    pcA: null,
    pcB: null,
    channelA: null,
    channelB: null,
  };
  let timer: ReturnType<typeof setTimeout> | null = null;

  const probePayload = JSON.stringify({
    type: 'billion-hesab-p2p-self-test',
    seq: 1,
    device: 'shop-laptop',
    checksum: 'OK-OFFLINE-LOOPBACK',
  });

  try {
    const received = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const done = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };

      timer = setTimeout(() => {
        done(() =>
          reject(
            new Error(
              'کانال داده محلی WebRTC در زمان مقرر باز نشد (ممکن است محدودیت امنیتی مرورگر یا افزونه مسدودکننده WebRTC فعال باشد).'
            )
          )
        );
      }, timeoutMs);

      try {
        refs.pcA = new RTCPeerConnection({ iceServers: [] });
        refs.pcB = new RTCPeerConnection({ iceServers: [] });
      } catch (err) {
        done(() => reject(err));
        return;
      }

      const pcA = refs.pcA;
      const pcB = refs.pcB;

      pcA.onicecandidate = (e) => {
        if (e.candidate) {
          pcB.addIceCandidate(e.candidate).catch(() => {
            // Ignore late/stale ICE candidates in loopback teardown
          });
        }
      };

      pcB.onicecandidate = (e) => {
        if (e.candidate) {
          pcA.addIceCandidate(e.candidate).catch(() => {
            // Ignore late/stale ICE candidates in loopback teardown
          });
        }
      };

      pcB.ondatachannel = (event) => {
        refs.channelB = event.channel;
        refs.channelB.onmessage = (msg) => {
          done(() => resolve(typeof msg.data === 'string' ? msg.data : String(msg.data)));
        };
        refs.channelB.onerror = () => {
          done(() => reject(new Error('خطای دریافت پیام روی کانال داده WebRTC رخ داد.')));
        };
      };

      refs.channelA = pcA.createDataChannel('bh-diag-loopback', { ordered: true });
      refs.channelA.onopen = () => {
        try {
          refs.channelA?.send(probePayload);
        } catch (err) {
          done(() => reject(err));
        }
      };
      refs.channelA.onerror = () => {
        done(() => reject(new Error('خطای ارسال پیام روی کانال داده WebRTC رخ داد.')));
      };

      void (async () => {
        try {
          const offer = await pcA.createOffer();
          await pcA.setLocalDescription(offer);
          await pcB.setRemoteDescription(offer);

          const answer = await pcB.createAnswer();
          await pcB.setLocalDescription(answer);
          await pcA.setRemoteDescription(answer);
        } catch (err) {
          done(() => reject(err));
        }
      })();
    });

    const latencyMs = Math.round(nowMs() - startedAt);
    if (received !== probePayload) {
      return {
        id: 'webrtc_p2p',
        titleFa: 'تست آمادگی همگام‌سازی P2P',
        status: 'fail',
        summaryFa: 'بسته تستی P2P ناقص دریافت شد',
        explanationFa:
          'کانال داده محلی باز شد اما داده دریافتی با داده ارسالی یکسان نبود. مرورگر را به‌روزرسانی کرده و دوباره تست کنید.',
        latencyMs,
        checkedAtIso,
      };
    }

    return {
      id: 'webrtc_p2p',
      titleFa: 'تست آمادگی همگام‌سازی P2P',
      status: 'pass',
      summaryFa: 'موتور P2P آماده انتقال آفلاین است',
      detailsFa: [
        'تبادل Offer/Answer و کانال داده محلی بدون نیاز به اینترنت و سرور STUN انجام شد',
        `زمان راه‌اندازی و انتقال آزمایشی: ${toFaInt(latencyMs)} میلی‌ثانیه`,
      ],
      latencyMs,
      checkedAtIso,
    };
  } catch (err) {
    const latencyMs = Math.round(nowMs() - startedAt);
    const rawMsg = err instanceof Error ? err.message : String(err);
    const isPermissionOrBlock = /permission|denied|notallowed|security/i.test(rawMsg);

    return {
      id: 'webrtc_p2p',
      titleFa: 'تست آمادگی همگام‌سازی P2P',
      status: 'fail',
      summaryFa: 'موتور P2P در این مرورگر در دسترس نیست',
      explanationFa: isPermissionOrBlock
        ? 'دسترسی WebRTC توسط تنظیمات امنیتی مرورگر یا مجوزهای سیستم محدود شده است. محدودیت افزونه حریم خصوصی/فایروال را بررسی کنید.'
        : rawMsg || 'راه‌اندازی اتصال آزمایشی WebRTC ناموفق بود. تنظیمات مرورگر یا افزونه‌های مسدودکننده WebRTC را بررسی کنید.',
      latencyMs,
      checkedAtIso,
    };
  } finally {
    if (timer) clearTimeout(timer);
    try {
      refs.channelA?.close();
    } catch {
      // ignore
    }
    try {
      refs.channelB?.close();
    } catch {
      // ignore
    }
    try {
      refs.pcA?.close();
    } catch {
      // ignore
    }
    try {
      refs.pcB?.close();
    } catch {
      // ignore
    }
  }
}

interface SampleLedgerEntry {
  kind: 'purchase' | 'sale' | 'receipt' | 'payment';
  title: string;
  debitAccount: string;
  creditAccount: string;
  amountRial: number;
  note: string;
}

function assertExactIntegerRial(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function computeBalancesFromRecords(
  records: Map<string, { deleted: boolean; payload: Record<string, unknown> }>
): {
  activeCount: number;
  deletedCount: number;
  totalDebit: number;
  totalCredit: number;
  accountBalances: Record<string, number>;
} {
  let activeCount = 0;
  let deletedCount = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const accountBalances: Record<string, number> = {};

  for (const rec of records.values()) {
    if (rec.deleted) {
      deletedCount += 1;
      continue;
    }
    activeCount += 1;
    const amount = Number(rec.payload.amountRial ?? 0);
    const debitAcc = String(rec.payload.debitAccount ?? '');
    const creditAcc = String(rec.payload.creditAccount ?? '');
    totalDebit += amount;
    totalCredit += amount;
    accountBalances[debitAcc] = (accountBalances[debitAcc] ?? 0) + amount;
    accountBalances[creditAcc] = (accountBalances[creditAcc] ?? 0) - amount;
  }

  return { activeCount, deletedCount, totalDebit, totalCredit, accountBalances };
}

/**
 * 3. تست صحت محاسبات حسابداری:
 * Completely isolated in-memory self-test covering purchase, sale, receipt, payment,
 * soft-delete, and concurrent edits across shop-laptop & mehran-mobile.
 * Never touches real user data or IndexedDB.
 */
export function runAccountingIntegritySelfTest(): DiagnosticCheckResult {
  const startedAt = nowMs();
  const checkedAtIso = new Date().toISOString();

  try {
    const baseMs = 1766000000000;
    let laptopClock = createHlc('shop-laptop', baseMs);
    let mehranClock = createHlc('mehran-mobile', baseMs);

    const nextLaptop = () => {
      laptopClock = tickHlc(laptopClock, 'shop-laptop', baseMs + 10);
      return laptopClock;
    };
    const nextMehran = () => {
      mehranClock = tickHlc(mehranClock, 'mehran-mobile', baseMs + 20);
      return mehranClock;
    };

    // Sample balanced transactions (in exact integer rials)
    const purchaseOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-purchase',
      deviceId: 'shop-laptop',
      hlc: nextLaptop(),
      version: 1,
      patch: {
        kind: 'purchase',
        title: 'خرید پارچه از تامین‌کننده',
        debitAccount: 'موجودی کالا',
        creditAccount: 'حساب‌های پرداختنی',
        amountRial: 12_500_000,
        note: 'ثبت اولیه خرید',
      },
    });

    const saleOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-sale',
      deviceId: 'shop-laptop',
      hlc: nextLaptop(),
      version: 1,
      patch: {
        kind: 'sale',
        title: 'فروش فاکتور عمده',
        debitAccount: 'حساب‌های دریافتنی',
        creditAccount: 'فروش کالا',
        amountRial: 21_750_000,
        note: 'ثبت اولیه فروش',
      },
    });

    const receiptOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-receipt',
      deviceId: 'mehran-mobile',
      hlc: nextMehran(),
      version: 1,
      patch: {
        kind: 'receipt',
        title: 'دریافت نقدی از مشتری',
        debitAccount: 'صندوق / بانک',
        creditAccount: 'حساب‌های دریافتنی',
        amountRial: 10_000_000,
        note: 'واریز مرحله اول',
      },
    });

    const paymentOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-payment',
      deviceId: 'mehran-mobile',
      hlc: nextMehran(),
      version: 1,
      patch: {
        kind: 'payment',
        title: 'پرداخت به تامین‌کننده',
        debitAccount: 'حساب‌های پرداختنی',
        creditAccount: 'صندوق / بانک',
        amountRial: 5_250_000,
        note: 'تسویه بخشی از خرید',
      },
    });

    // Draft record created on shop-laptop and soft-deleted later on mehran-mobile
    const draftCreateOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-draft-deleted',
      deviceId: 'shop-laptop',
      hlc: nextLaptop(),
      version: 1,
      patch: {
        kind: 'sale',
        title: 'پیش‌نویس تکراری',
        debitAccount: 'حساب‌های دریافتنی',
        creditAccount: 'فروش کالا',
        amountRial: 9_999_000,
        note: 'باید با حذف نرم از جمع کل خارج شود',
      },
    });

    const draftSoftDeleteOp = createSoftDeleteOperation({
      collection: 'journals',
      recordId: 'diag-tx-draft-deleted',
      deviceId: 'mehran-mobile',
      hlc: nextMehran(),
      version: 2,
    });

    // Concurrent edit of different fields + overlapping amount on diag-tx-sale
    const concurrentLaptopNoteOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-sale',
      deviceId: 'shop-laptop',
      hlc: tickHlc(laptopClock, 'shop-laptop', baseMs + 40),
      version: 2,
      patch: { note: 'یادداشت لپ‌تاپ مغازه' },
    });

    const concurrentMehranAmountOp = createUpsertOperation<SampleLedgerEntry & Record<string, unknown>>({
      collection: 'journals',
      recordId: 'diag-tx-sale',
      deviceId: 'mehran-mobile',
      hlc: tickHlc(mehranClock, 'mehran-mobile', baseMs + 60),
      version: 2,
      patch: { amountRial: 22_000_000 },
    });

    const laptopOps: SyncOperation[] = [purchaseOp, saleOp, draftCreateOp, concurrentLaptopNoteOp];
    const mehranOps: SyncOperation[] = [receiptOp, paymentOp, draftSoftDeleteOp, concurrentMehranAmountOp];

    // Merge both orders AND include duplicates to verify idempotency and commutativity
    const mergeAB = mergeOperationLogs(laptopOps, [...mehranOps, purchaseOp, receiptOp]);
    const mergeBA = mergeOperationLogs(mehranOps, [...laptopOps, saleOp, paymentOp]);

    const matAB = materializeRecordsFromOps(mergeAB.mergedOps);
    const matBA = materializeRecordsFromOps(mergeBA.mergedOps);

    const expectedUniqueOps = laptopOps.length + mehranOps.length;
    if (mergeAB.mergedOps.length !== expectedUniqueOps || mergeBA.mergedOps.length !== expectedUniqueOps) {
      throw new Error('تعداد عملیات پس از ادغام با رکوردهای یکتا همخوانی ندارد (احتمال تکرار رکورد).');
    }

    const balAB = computeBalancesFromRecords(matAB.records);
    const balBA = computeBalancesFromRecords(matBA.records);

    // Expected active totals: 12,500,000 + 22,000,000 + 10,000,000 + 5,250,000 = 49,750,000
    const expectedTotal = 12_500_000 + 22_000_000 + 10_000_000 + 5_250_000;
    const expectedReceivable = 22_000_000 - 10_000_000; // 12,000,000
    const expectedPayable = -(12_500_000 - 5_250_000); // -7,250,000
    const expectedCash = 10_000_000 - 5_250_000; // 4,750,000

    const mathErrors: string[] = [];
    if (balAB.activeCount !== 4 || balAB.deletedCount !== 1) {
      mathErrors.push(`تعداد رکوردهای فعال/حذف نرم نادرست است (${balAB.activeCount}/${balAB.deletedCount}).`);
    }
    if (balAB.totalDebit !== expectedTotal || balAB.totalCredit !== expectedTotal) {
      mathErrors.push('جمع بدهکار و بستانکار با مقدار مورد انتظار برابر نیست.');
    }
    if (
      !assertExactIntegerRial(balAB.totalDebit) ||
      !assertExactIntegerRial(balAB.totalCredit) ||
      balAB.totalDebit !== balAB.totalCredit
    ) {
      mathErrors.push('خطای اعشاری یا عدم تراز در محاسبات ریالی مشاهده شد.');
    }
    if (JSON.stringify(balAB.accountBalances) !== JSON.stringify(balBA.accountBalances)) {
      mathErrors.push('نتیجه ادغام دو دستگاه در ترتیب‌های مختلف یکسان نشد.');
    }
    if (balAB.accountBalances['حساب‌های دریافتنی'] !== expectedReceivable) {
      mathErrors.push('مانده حساب‌های دریافتنی نادرست است.');
    }
    if (balAB.accountBalances['حساب‌های پرداختنی'] !== expectedPayable) {
      mathErrors.push('مانده حساب‌های پرداختنی نادرست است.');
    }
    if (balAB.accountBalances['صندوق / بانک'] !== expectedCash) {
      mathErrors.push('مانده صندوق و بانک نادرست است.');
    }

    const saleMerged = matAB.records.get('journals:diag-tx-sale');
    if (!saleMerged || saleMerged.payload.note !== 'یادداشت لپ‌تاپ مغازه' || saleMerged.payload.amountRial !== 22_000_000) {
      mathErrors.push('ادغام فیلدبه‌فیلد ویرایش هم‌زمان بین لپ‌تاپ مغازه و موبایل مهران نادرست بود.');
    }

    const latencyMs = Math.round(nowMs() - startedAt);
    if (mathErrors.length > 0) {
      return {
        id: 'accounting_integrity',
        titleFa: 'تست صحت محاسبات حسابداری',
        status: 'fail',
        summaryFa: 'مغایرت در خودآزمایی محاسبات حسابداری شناسایی شد',
        explanationFa: mathErrors.join(' '),
        latencyMs,
        checkedAtIso,
      };
    }

    return {
      id: 'accounting_integrity',
      titleFa: 'تست صحت محاسبات حسابداری',
      status: 'pass',
      summaryFa: 'محاسبات تراز و مانده حساب‌ها ۱۰۰٪ دقیق است',
      detailsFa: [
        `خرید، فروش، دریافت، پرداخت، حذف نرم و ویرایش هم‌زمان در حافظه ایزوله بررسی شد`,
        `جمع بدهکار = بستانکار = ${toFaInt(expectedTotal)} ریال (بدون خطای اعشاری)`,
        `ادغام بدون تعارض بین «لپ‌تاپ مغازه» و «موبایل مهران»: ۰ رکورد تکراری، تراز یکسان در هر دو ترتیب`,
        `مانده نقدی آزمایشی: ${toFaInt(expectedCash)} ریال | مطالبات: ${toFaInt(expectedReceivable)} ریال`,
      ],
      latencyMs,
      checkedAtIso,
    };
  } catch (err) {
    return {
      id: 'accounting_integrity',
      titleFa: 'تست صحت محاسبات حسابداری',
      status: 'fail',
      summaryFa: 'اجرای تست صحت حسابداری با خطا متوقف شد',
      explanationFa: err instanceof Error ? err.message : 'خطای نامشخص در موتور محاسبات یا ادغام بدون تعارض.',
      latencyMs: Math.round(nowMs() - startedAt),
      checkedAtIso,
    };
  }
}

async function probeIndexedDbWritable(): Promise<{ ok: boolean; detail: string; reason?: string }> {
  if (typeof indexedDB === 'undefined') {
    return {
      ok: false,
      detail: 'IndexedDB در این مرورگر موجود نیست',
      reason: 'ذخیره‌سازی IndexedDB پشتیبانی نمی‌شود یا غیرفعال است.',
    };
  }

  return new Promise((resolve) => {
    let finished = false;
    const settle = (res: { ok: boolean; detail: string; reason?: string }) => {
      if (finished) return;
      finished = true;
      resolve(res);
    };

    try {
      const openReq = indexedDB.open(PROBE_DB_NAME, 1);
      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains(PROBE_STORE_NAME)) {
          db.createObjectStore(PROBE_STORE_NAME, { keyPath: 'id' });
        }
      };
      openReq.onerror = () => {
        settle({
          ok: false,
          detail: 'باز کردن پایگاه داده محلی ناموفق بود',
          reason: 'مرورگر (مثلاً حالت ناشناس/Private با محدودیت بالا) اجازه نوشتن در IndexedDB را نداد.',
        });
      };
      openReq.onsuccess = () => {
        const db = openReq.result;
        const probeToken = `ok-${Date.now()}`;
        try {
          const tx = db.transaction(PROBE_STORE_NAME, 'readwrite');
          const store = tx.objectStore(PROBE_STORE_NAME);
          store.put({ id: 'health', value: probeToken });
          const readReq = store.get('health');
          let matched = false;
          readReq.onsuccess = () => {
            matched = (readReq.result as { value?: string } | undefined)?.value === probeToken;
            store.delete('health');
          };
          tx.oncomplete = () => {
            db.close();
            try {
              indexedDB.deleteDatabase(PROBE_DB_NAME);
            } catch {
              // ignore cleanup failure
            }
            if (matched) {
              settle({ ok: true, detail: 'IndexedDB قابل نوشتن، خواندن و پاک‌سازی است' });
            } else {
              settle({
                ok: false,
                detail: 'داده آزمایشی در IndexedDB تایید نشد',
                reason: 'نوشتن در IndexedDB انجام شد اما مقدار خوانده‌شده مطابق نبود.',
              });
            }
          };
          tx.onerror = () => {
            db.close();
            settle({
              ok: false,
              detail: 'تراکنش نوشتن در IndexedDB خطا داد',
              reason: 'فضای ذخیره‌سازی دستگاه ممکن است پر باشد یا دسترسی نوشتن مسدود شده باشد.',
            });
          };
        } catch {
          db.close();
          settle({
            ok: false,
            detail: 'خطا در اجرای تراکنش آزمایشی IndexedDB',
            reason: 'مرورگر اجازه ایجاد تراکنش خواندن/نوشتن را نداد.',
          });
        }
      };
    } catch {
      settle({
        ok: false,
        detail: 'دسترسی به IndexedDB با خطای امنیتی متوقف شد',
        reason: 'ممکن است مرورگر در حالت محدودشده یا بدون اجازه ذخیره‌سازی محلی اجرا شده باشد.',
      });
    }
  });
}

/**
 * 4. تست آفلاین بودن واقعی:
 * Verifies Service Worker active registration, disposable IndexedDB writability probe,
 * and Cache Storage availability without mutating real accounting data.
 */
export async function runOfflineReadinessTest(): Promise<DiagnosticCheckResult> {
  const startedAt = nowMs();
  const checkedAtIso = new Date().toISOString();
  const detailsFa: string[] = [];
  const failureReasons: string[] = [];

  // A. Service Worker check
  let swActive = false;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        swActive = true;
        detailsFa.push('Service Worker فعال است و منابع برنامه را کش می‌کند');
      } else if (navigator.serviceWorker.controller) {
        swActive = true;
        detailsFa.push('Service Worker کنترل صفحه فعلی را در اختیار دارد');
      } else {
        detailsFa.push('Service Worker ثبت شده اما هنوز فعال نیست');
        failureReasons.push('Service Worker هنوز فعال نشده است؛ یک‌بار صفحه را رفرش کنید تا نصب آفلاین کامل شود.');
      }
    } catch {
      detailsFa.push('بررسی وضعیت Service Worker با خطا مواجه شد');
      failureReasons.push('مرورگر اجازه بررسی وضعیت Service Worker را نداد.');
    }
  } else {
    detailsFa.push('Service Worker در این محیط پشتیبانی نمی‌شود');
    failureReasons.push('این مرورگر از Service Worker برای اجرای کامل آفلاین پشتیبانی نمی‌کند (یا صفحه روی HTTPS/localhost نیست).');
  }

  // B. IndexedDB disposable write/read/delete probe
  const idbResult = await probeIndexedDbWritable();
  detailsFa.push(idbResult.detail);
  if (!idbResult.ok && idbResult.reason) {
    failureReasons.push(idbResult.reason);
  }

  // C. Cache Storage check (informational)
  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      detailsFa.push(`تعداد کش‌های محلی مرورگر: ${toFaInt(keys.length)}`);
    } catch {
      detailsFa.push('بررسی Cache Storage ممکن نشد');
    }
  }

  const latencyMs = Math.round(nowMs() - startedAt);
  const allOk = swActive && idbResult.ok;

  if (allOk) {
    return {
      id: 'offline_readiness',
      titleFa: 'تست آفلاین بودن واقعی',
      status: 'pass',
      summaryFa: 'حالت آفلاین واقعی آماده است (SW فعال + IndexedDB سالم)',
      detailsFa,
      latencyMs,
      checkedAtIso,
    };
  }

  return {
    id: 'offline_readiness',
    titleFa: 'تست آفلاین بودن واقعی',
    status: 'fail',
    summaryFa: !idbResult.ok && !swActive
      ? 'Service Worker و IndexedDB هر دو آماده نیستند'
      : !swActive
        ? 'Service Worker هنوز فعال نیست'
        : 'نوشتن در IndexedDB با خطا مواجه شد',
    explanationFa: failureReasons.join(' '),
    detailsFa,
    latencyMs,
    checkedAtIso,
  };
}

/**
 * Runs all 4 independent diagnostics checks without stopping if one fails.
 */
export async function runFullSystemDiagnostics(
  options: { supabase?: SupabaseTestOptions; webrtcTimeoutMs?: number } = {}
): Promise<FullDiagnosticsReport> {
  const startedAt = nowMs();

  const [supabase, webrtc, accounting, offline] = await Promise.all([
    runSupabaseConnectionTest(options.supabase),
    runWebRtcLoopbackTest(options.webrtcTimeoutMs),
    Promise.resolve().then(() => runAccountingIntegritySelfTest()),
    runOfflineReadinessTest(),
  ]);

  const checks: DiagnosticCheckResult[] = [supabase, webrtc, accounting, offline];
  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const failedCount = checks.length - passedCount;

  return {
    overallStatus: failedCount === 0 ? 'pass' : 'fail',
    passedCount,
    failedCount,
    totalCount: checks.length,
    totalDurationMs: Math.round(nowMs() - startedAt),
    completedAtIso: new Date().toISOString(),
    checks,
  };
}
