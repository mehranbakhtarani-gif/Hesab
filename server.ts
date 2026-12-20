import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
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

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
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
