import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown): { status: number; code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  if (/API_KEY_INVALID|API key not valid/i.test(raw)) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'کلید Gemini API نامعتبر است. لطفاً کلید را در بخش Settings > Secrets بررسی کنید.',
    };
  }
  if (/PERMISSION_DENIED|403/.test(raw)) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'دسترسی کلید Gemini API رد شد. لطفاً کلید یا دسترسی را در Settings > Secrets بررسی کنید.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/.test(raw)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'سهمیه Gemini API موقتاً تکمیل شده است. می‌توانید چند لحظه دیگر تلاش کنید یا از موتور بومی آفلاین استفاده کنید.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: `خطا در ارتباط با سرویس هوش مصنوعی Gemini: ${raw}`,
  };
}

let cachedFxRates: { fetchedAt: number; rates: Record<string, number> } | null = null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health & API Capabilities Check
  app.get('/api/health', (_req: Request, res: Response) => {
    const hasGemini = Boolean(
      (process.env.GEMINI_API_KEY || '').trim() &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      service: 'billion-hesab-erp-server',
      geminiConfigured: hasGemini,
      model: 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  });

  // Live FX proxy endpoint (EUR/USD/AED/TRY/CNY reference spot rates)
  app.get('/api/live-fx', async (_req: Request, res: Response) => {
    const now = Date.now();
    if (cachedFxRates && now - cachedFxRates.fetchedAt < 5 * 60_000) {
      res.json({ ok: true, cached: true, rates: cachedFxRates.rates });
      return;
    }
    try {
      const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(4500),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { rates?: Record<string, number> };
      const r = data.rates ?? {};
      const usdToIrr = 685_000;
      const computed = {
        USD: usdToIrr,
        EUR: r.EUR ? Math.round(usdToIrr / r.EUR) : 724_500,
        AED: r.AED ? Math.round(usdToIrr / r.AED) : 186_500,
        CNY: r.CNY ? Math.round(usdToIrr / r.CNY) : 94_800,
        TRY: r.TRY ? Math.round(usdToIrr / r.TRY) : 19_600,
        USDT: usdToIrr + 4_000,
      };
      cachedFxRates = { fetchedAt: now, rates: computed };
      res.json({ ok: true, cached: false, rates: computed });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'دریافت نرخ لحظه‌ای ارز با خطا مواجه شد.',
      });
    }
  });

  // Real Server-Side Gemini AI Financial Copilot (Interactions API)
  app.post('/api/ai/copilot', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error:
          'کلید GEMINI_API_KEY روی سرور تنظیم نشده است. لطفاً کلید را در Settings > Secrets قرار دهید یا از موتور بومی آفلاین (Local-SLM) استفاده کنید.',
      });
      return;
    }

    const { prompt, financialContext, history } = req.body as {
      prompt?: string;
      financialContext?: unknown;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: 'متن پرسش خالی است.' });
      return;
    }

    const systemInstruction = `شما دستیار ارشد هوش مصنوعی و مدیر مالی (CFO Copilot) در سامانه حسابداری «بیلیون حساب» هستید.
قوانین پاسخ‌گویی:
1. همیشه به فارسی رسمی، دقیق و ساختاریافته پاسخ دهید و تنها به اعداد موجود در بافت مالی ارائه‌شده استناد کنید.
2. واحد مبالغ را در متن به روشنی ذکر کنید و تحلیل عملیاتی، ریسک نقدینگی، کنترل مودیان/ارزش افزوده، چک‌ها و موجودی انبار ارائه دهید.
3. در خروجی JSON ساخت‌یافته، متن پاسخ کامل (reply) و در صورت مرتبط بودن، اقدامات پیشنهادی قابل اجرا (suggestedActions) را مشخص کنید.
ماژول‌های معتبر سامانه: dashboard, ledger, invoices, inventory, treasury, parties, reports, accounts, currencies, audit, commercial, corporate, settings.`;

    const contextSummary = JSON.stringify(financialContext ?? {}, null, 0).slice(0, 12000);
    const historySnippet = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h) => `${h.role === 'user' ? 'کاربر' : 'دستیار'}: ${h.text}`)
          .join('\n')
      : '';

    const composedInput = [
      `بافت زنده داده‌های حسابداری:\n${contextSummary}`,
      historySnippet ? `تاریخچه گفتگوی اخیر:\n${historySnippet}` : '',
      `پرسش کاربر:\n${prompt.trim()}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: composedInput,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string', description: 'تحلیل و پاسخ جامع فارسی برای مدیر مالی یا حسابدار' },
              suggestedActions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      description: 'یکی از navigate یا finalize_clean_drafts یا generate_debtor_reminders',
                    },
                    label: { type: 'string' },
                    module: { type: 'string' },
                  },
                  required: ['type', 'label'],
                },
              },
            },
            required: ['reply'],
          },
        },
      });

      const rawText = (interaction.output_text || '').trim();
      let parsed: {
        reply?: string;
        suggestedActions?: Array<{ type: string; label: string; module?: string }>;
      } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { reply: rawText || 'پاسخی از مدل دریافت نشد.' };
      }

      res.json({
        ok: true,
        model: 'gemini-4-hydrogen',
        reply: parsed.reply || rawText,
        suggestedActions: Array.isArray(parsed.suggestedActions) ? parsed.suggestedActions : [],
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Real Server-Side Gemini Vision Receipt / Invoice OCR Scanner
  app.post('/api/ai/vision-scan', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        error:
          'کلید GEMINI_API_KEY برای تحلیل تصویر با Gemini Vision تنظیم نشده است. لطفاً در Settings > Secrets بررسی کنید.',
      });
      return;
    }

    const { imageBase64, mimeType, note } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      note?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ ok: false, code: 'BAD_REQUEST', error: 'تصویر معتبر ارسال نشده است.' });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const safeMime =
      mimeType && /^image\/(png|jpeg|jpg|webp)$/i.test(mimeType) ? mimeType : 'image/jpeg';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text:
              `اطلاعات این تصویر فاکتور یا فیش مالی را به دقت استخراج کن و به ریال تبدیل کن.` +
              (note ? ` توضیح کاربر: ${note}` : ''),
          },
        ],
        system_instruction:
          'شما متخصص استخراج اطلاعات اسناد حسابداری و فاکتورهای فارسی (OCR) هستید. اگر مبلغی در تصویر مشخص نبود 0 برگردان.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              documentKind: { type: 'string', description: 'invoice یا receipt یا voucher' },
              partyName: { type: 'string' },
              productOrDescription: { type: 'string' },
              dateShamsi: { type: 'string' },
              quantity: { type: 'number' },
              unitPriceIrr: { type: 'number' },
              totalAmountIrr: { type: 'number' },
              summary: { type: 'string' },
            },
            required: ['documentKind', 'partyName', 'productOrDescription', 'totalAmountIrr', 'summary'],
          },
        },
      });

      const raw = (interaction.output_text || '{}').trim();
      const extracted = JSON.parse(raw) as Record<string, unknown>;
      res.json({ ok: true, model: 'gemini-4-hydrogen', extracted });
    } catch (err) {
      const classified = classifyGeminiError(err);
      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  /* ============================================================================
   * AUTHENTICATED LAN / NETWORK MESH RELAY (/api/mesh/*)
   * ============================================================================ */
  const MESH_SPOOL_FILE = '/tmp/billion-hesab-mesh-spool.json';
  const MAX_QUEUE_PER_DEVICE = 100;
  const MAX_SEEN_NONCES = 2000;
  const MAX_ENVELOPE_BYTES = 512 * 1024;

  interface RegisteredMeshDevice {
    deviceId: string;
    deviceName: string;
    publicKeyB64: string;
    fingerprint: string;
    deviceToken: string;
    pairedTokens: string[];
    updatedAt: string;
  }

  interface RelayEnvelope {
    messageId: string;
    fromDeviceId: string;
    fromName: string;
    targetDeviceId: string;
    relayViaDeviceId?: string;
    hopCount: number;
    nonce: string;
    type: 'PING' | 'STATE_DELTA' | 'HEALTH_PING' | 'HEALTH_ACK' | 'REVOKE_PEER';
    storageKey?: string;
    payload?: unknown;
    sentAt: string;
    enqueuedAt: string;
  }

  interface RelayAckReceipt {
    messageId: string;
    fromDeviceId: string;
    ackedByDeviceId: string;
    ackedAt: string;
  }

  interface MeshSpoolState {
    devices: Record<string, RegisteredMeshDevice>;
    revokedTokens: Record<string, string>;
    revokedDevices: Record<string, string>;
    inbox: Record<string, RelayEnvelope[]>;
    acks: Record<string, RelayAckReceipt[]>;
    seenNonces: Array<{ key: string; ts: number }>;
  }

  let meshSpool: MeshSpoolState = {
    devices: {},
    revokedTokens: {},
    revokedDevices: {},
    inbox: {},
    acks: {},
    seenNonces: [],
  };

  try {
    const raw = await fs.readFile(MESH_SPOOL_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<MeshSpoolState>;
    if (parsed && typeof parsed === 'object') {
      meshSpool = {
        devices: parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
        revokedTokens:
          parsed.revokedTokens && typeof parsed.revokedTokens === 'object'
            ? parsed.revokedTokens
            : {},
        revokedDevices:
          parsed.revokedDevices && typeof parsed.revokedDevices === 'object'
            ? parsed.revokedDevices
            : {},
        inbox: parsed.inbox && typeof parsed.inbox === 'object' ? parsed.inbox : {},
        acks: parsed.acks && typeof parsed.acks === 'object' ? parsed.acks : {},
        seenNonces: Array.isArray(parsed.seenNonces) ? parsed.seenNonces : [],
      };
    }
  } catch {
    // First boot or empty spool; keep fresh state
  }

  const persistMeshSpool = async () => {
    try {
      const tmpPath = `${MESH_SPOOL_FILE}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(meshSpool), 'utf8');
      await fs.rename(tmpPath, MESH_SPOOL_FILE);
    } catch {
      // Ignore write failures in read-only environments; memory spool remains active
    }
  };

  const isValidMeshId = (val: unknown): val is string =>
    typeof val === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(val.trim());

  const isValidMeshToken = (val: unknown): val is string =>
    typeof val === 'string' && val.trim().length >= 16 && val.trim().length <= 256;

  const extractBearerToken = (req: Request): string => {
    const auth = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    return m ? m[1].trim() : '';
  };

  const timingSafeEqualStr = (a: string, b: string): boolean => {
    if (!a || !b) return false;
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  };

  const isTokenRevoked = (token: string): boolean =>
    Object.keys(meshSpool.revokedTokens).some((rt) => timingSafeEqualStr(rt, token));

  const authenticateDeviceBearer = (req: Request, deviceId: string): boolean => {
    const token = extractBearerToken(req);
    if (!token || isTokenRevoked(token)) return false;
    const dev = meshSpool.devices[deviceId];
    if (!dev) return false;
    return timingSafeEqualStr(dev.deviceToken, token);
  };

  app.get('/api/mesh/health', (_req: Request, res: Response) => {
    const queuedMessagesCount = Object.values(meshSpool.inbox).reduce(
      (s, list) => s + list.length,
      0
    );
    res.json({
      ok: true,
      service: 'billion-hesab-mesh-relay',
      deviceCount: Object.keys(meshSpool.devices).length,
      queuedMessagesCount,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/mesh/register', async (req: Request, res: Response) => {
    const body = req.body as {
      deviceId?: string;
      deviceName?: string;
      publicKeyB64?: string;
      fingerprint?: string;
      deviceToken?: string;
      pairedTokens?: unknown[];
    };

    if (!isValidMeshId(body.deviceId) || !isValidMeshToken(body.deviceToken)) {
      res.status(400).json({ ok: false, error: 'شناسه دستگاه یا توکن احراز هویت معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    if (meshSpool.revokedDevices[deviceId]) {
      res.status(403).json({ ok: false, error: 'این دستگاه در شبکه مش مسدود یا لغو شده است.' });
      return;
    }

    const deviceToken = body.deviceToken.trim();
    const existing = meshSpool.devices[deviceId];
    if (existing) {
      const bearer = extractBearerToken(req);
      const authOk =
        (bearer && timingSafeEqualStr(existing.deviceToken, bearer)) ||
        timingSafeEqualStr(existing.deviceToken, deviceToken);
      if (!authOk) {
        res.status(401).json({ ok: false, error: 'تطابق توکن دستگاه موجود تایید نشد.' });
        return;
      }
    }

    const pairedTokens = Array.isArray(body.pairedTokens)
      ? body.pairedTokens
          .filter((t): t is string => isValidMeshToken(t))
          .map((t) => t.trim())
          .slice(0, 32)
      : [];

    meshSpool.devices[deviceId] = {
      deviceId,
      deviceName:
        typeof body.deviceName === 'string' && body.deviceName.trim()
          ? body.deviceName.trim().slice(0, 80)
          : 'ایستگاه حسابداری',
      publicKeyB64:
        typeof body.publicKeyB64 === 'string' ? body.publicKeyB64.slice(0, 512) : '',
      fingerprint:
        typeof body.fingerprint === 'string' ? body.fingerprint.slice(0, 128) : '',
      deviceToken,
      pairedTokens,
      updatedAt: new Date().toISOString(),
    };
    await persistMeshSpool();

    res.json({
      ok: true,
      deviceId,
      pairedTokenCount: pairedTokens.length,
      registeredDevices: Object.keys(meshSpool.devices).length,
    });
  });

  app.post('/api/mesh/enqueue', async (req: Request, res: Response) => {
    const bearer = extractBearerToken(req);
    if (!bearer || isTokenRevoked(bearer)) {
      res.status(401).json({ ok: false, error: 'هدر Bearer نامعتبر یا منقضی شده است.' });
      return;
    }

    const rawSize = Buffer.byteLength(JSON.stringify(req.body ?? {}), 'utf8');
    if (rawSize > MAX_ENVELOPE_BYTES) {
      res.status(413).json({ ok: false, error: 'حجم بسته ارسالی از سقف ۵۱۲ کیلوبایت بیشتر است.' });
      return;
    }

    const body = req.body as {
      fromDeviceId?: string;
      fromName?: string;
      targetDeviceId?: string;
      relayViaDeviceId?: string;
      hopCount?: number;
      nonce?: string;
      type?: RelayEnvelope['type'];
      storageKey?: string;
      payload?: unknown;
      sentAt?: string;
    };

    if (!isValidMeshId(body.fromDeviceId) || !isValidMeshId(body.targetDeviceId)) {
      res.status(400).json({ ok: false, error: 'شناسه مبدا یا مقصد معتبر نیست.' });
      return;
    }
    if (typeof body.nonce !== 'string' || body.nonce.trim().length < 8 || body.nonce.length > 96) {
      res.status(400).json({ ok: false, error: 'شناسه یکتای ضدتکرار (nonce) نامعتبر است.' });
      return;
    }

    const fromDeviceId = body.fromDeviceId.trim();
    const targetDeviceId = body.targetDeviceId.trim();
    if (meshSpool.revokedDevices[fromDeviceId] || meshSpool.revokedDevices[targetDeviceId]) {
      res.status(403).json({ ok: false, error: 'ارسال بسته به یا از دستگاه لغوشده مجاز نیست.' });
      return;
    }

    const senderDev = meshSpool.devices[fromDeviceId];
    const targetDev = meshSpool.devices[targetDeviceId];
    const authorizedBySender = senderDev ? timingSafeEqualStr(senderDev.deviceToken, bearer) : false;
    const authorizedByTargetPaired = targetDev
      ? targetDev.pairedTokens.some((pt) => timingSafeEqualStr(pt, bearer)) ||
        timingSafeEqualStr(targetDev.deviceToken, bearer)
      : false;
    const authorizedBySenderPaired = senderDev
      ? senderDev.pairedTokens.some((pt) => timingSafeEqualStr(pt, bearer))
      : false;

    if (!authorizedBySender && !authorizedByTargetPaired && !authorizedBySenderPaired) {
      res.status(403).json({ ok: false, error: 'مجوز ارسال برای این زوج دستگاه تایید نشد.' });
      return;
    }

    const nonceKey = `${fromDeviceId}:${body.nonce.trim()}`;
    const nowMs = Date.now();
    meshSpool.seenNonces = meshSpool.seenNonces.filter((n) => nowMs - n.ts < 24 * 60 * 60_000);
    if (meshSpool.seenNonces.some((n) => n.key === nonceKey)) {
      res.status(409).json({ ok: false, error: 'بسته تکراری (Replay Detected) رد شد.' });
      return;
    }
    meshSpool.seenNonces.push({ key: nonceKey, ts: nowMs });
    if (meshSpool.seenNonces.length > MAX_SEEN_NONCES) {
      meshSpool.seenNonces = meshSpool.seenNonces.slice(-MAX_SEEN_NONCES);
    }

    const hopCount = Math.max(0, Math.min(1, Number(body.hopCount) || 0));
    const deliveryTarget =
      isValidMeshId(body.relayViaDeviceId) &&
      body.relayViaDeviceId.trim() !== targetDeviceId &&
      hopCount === 0 &&
      meshSpool.devices[body.relayViaDeviceId.trim()]
        ? body.relayViaDeviceId.trim()
        : targetDeviceId;

    const existingInbox = meshSpool.inbox[deliveryTarget] ?? [];
    if (existingInbox.length >= MAX_QUEUE_PER_DEVICE) {
      existingInbox.shift();
    }

    const messageId = `msg-${crypto.randomUUID()}`;
    const envelope: RelayEnvelope = {
      messageId,
      fromDeviceId,
      fromName:
        typeof body.fromName === 'string' && body.fromName.trim()
          ? body.fromName.trim().slice(0, 80)
          : senderDev?.deviceName ?? fromDeviceId,
      targetDeviceId,
      relayViaDeviceId: deliveryTarget !== targetDeviceId ? deliveryTarget : undefined,
      hopCount: deliveryTarget !== targetDeviceId ? 1 : hopCount,
      nonce: body.nonce.trim(),
      type: body.type ?? 'STATE_DELTA',
      storageKey: typeof body.storageKey === 'string' ? body.storageKey.slice(0, 80) : undefined,
      payload: body.payload,
      sentAt: typeof body.sentAt === 'string' ? body.sentAt : new Date().toISOString(),
      enqueuedAt: new Date().toISOString(),
    };

    existingInbox.push(envelope);
    meshSpool.inbox[deliveryTarget] = existingInbox;
    await persistMeshSpool();

    res.json({
      ok: true,
      messageId,
      queuedFor: deliveryTarget,
      hopCount: envelope.hopCount,
    });
  });

  app.get('/api/mesh/inbox', (req: Request, res: Response) => {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    if (!isValidMeshId(deviceId)) {
      res.status(400).json({ ok: false, error: 'پارامتر deviceId معتبر نیست.' });
      return;
    }
    if (meshSpool.revokedDevices[deviceId]) {
      res.status(403).json({ ok: false, error: 'دستگاه لغو شده است.' });
      return;
    }
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت صندوق پیام ناموفق بود.' });
      return;
    }
    const messages = meshSpool.inbox[deviceId] ?? [];
    res.json({
      ok: true,
      deviceId,
      messages,
    });
  });

  app.post('/api/mesh/ack', async (req: Request, res: Response) => {
    const body = req.body as { deviceId?: string; messageIds?: string[] };
    if (!isValidMeshId(body.deviceId) || !Array.isArray(body.messageIds)) {
      res.status(400).json({ ok: false, error: 'درخواست تایید دریافت معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت تایید دریافت ناموفق بود.' });
      return;
    }

    const ackSet = new Set(body.messageIds.filter((x): x is string => typeof x === 'string'));
    const current = meshSpool.inbox[deviceId] ?? [];
    const remaining: RelayEnvelope[] = [];
    const ackedAt = new Date().toISOString();
    let ackedCount = 0;

    for (const msg of current) {
      if (ackSet.has(msg.messageId)) {
        ackedCount += 1;
        const senderAcks = meshSpool.acks[msg.fromDeviceId] ?? [];
        senderAcks.push({
          messageId: msg.messageId,
          fromDeviceId: msg.fromDeviceId,
          ackedByDeviceId: deviceId,
          ackedAt,
        });
        meshSpool.acks[msg.fromDeviceId] = senderAcks.slice(-MAX_QUEUE_PER_DEVICE);
      } else {
        remaining.push(msg);
      }
    }

    meshSpool.inbox[deviceId] = remaining;
    await persistMeshSpool();
    res.json({ ok: true, ackedCount, remainingCount: remaining.length });
  });

  app.get('/api/mesh/acks', async (req: Request, res: Response) => {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId.trim() : '';
    if (!isValidMeshId(deviceId)) {
      res.status(400).json({ ok: false, error: 'پارامتر deviceId معتبر نیست.' });
      return;
    }
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت دریافت رسید ناموفق بود.' });
      return;
    }
    const acks = meshSpool.acks[deviceId] ?? [];
    if (req.query.consume === '1' && acks.length > 0) {
      meshSpool.acks[deviceId] = [];
      await persistMeshSpool();
    }
    res.json({ ok: true, acks });
  });

  app.post('/api/mesh/revoke', async (req: Request, res: Response) => {
    const body = req.body as { deviceId?: string; targetDeviceId?: string; pairedToken?: string };
    if (!isValidMeshId(body.deviceId) || !isValidMeshId(body.targetDeviceId)) {
      res.status(400).json({ ok: false, error: 'شناسه دستگاه معتبر نیست.' });
      return;
    }
    const deviceId = body.deviceId.trim();
    const targetDeviceId = body.targetDeviceId.trim();
    if (!authenticateDeviceBearer(req, deviceId)) {
      res.status(401).json({ ok: false, error: 'احراز هویت لغو اتصال ناموفق بود.' });
      return;
    }

    const now = new Date().toISOString();
    meshSpool.revokedDevices[targetDeviceId] = now;
    if (isValidMeshToken(body.pairedToken)) {
      meshSpool.revokedTokens[body.pairedToken.trim()] = now;
    }
    meshSpool.inbox[targetDeviceId] = (meshSpool.inbox[targetDeviceId] ?? []).filter(
      (m) => m.fromDeviceId !== deviceId
    );
    meshSpool.inbox[deviceId] = (meshSpool.inbox[deviceId] ?? []).filter(
      (m) => m.fromDeviceId !== targetDeviceId
    );
    await persistMeshSpool();

    res.json({ ok: true, revokedDeviceId: targetDeviceId, revokedAt: now });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Workaround for Vite 8.3 client unconditionally opening a WebSocket even when server.ws === false
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middlewareMode */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Billion Hesab server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
