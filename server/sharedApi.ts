import type { Express, Request, Response } from 'express';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const DEVICE_LABELS: Record<string, string> = {
  mehran_mobile: 'موبایل مهران',
  ehsan_mobile: 'موبایل احسان',
  shop_laptop: 'لپ‌تاپ مغازه',
};
const DEVICE_IDS = new Set(Object.keys(DEVICE_LABELS));
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_REQUEST_BYTES = 2_500_000;
const OPERATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type DeviceId = 'mehran_mobile' | 'ehsan_mobile' | 'shop_laptop';
type JsonRecord = Record<string, unknown>;
type WorkspaceConfig = {
  setup_completed: boolean;
  bootstrap_token_hash: string | null;
  shared_password_salt: string | null;
  shared_password_hash: string | null;
};
type SessionClaims = { sessionId: string; deviceId: DeviceId };
type DbErrorBody = { message?: string; code?: string; details?: string; hint?: string };

class DatabaseError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqualHex(leftHex: string, rightHex: string): boolean {
  if (!/^(?:[0-9a-f]{2})+$/i.test(leftHex) || !/^(?:[0-9a-f]{2})+$/i.test(rightHex)) return false;
  const left = Buffer.from(leftHex, 'hex');
  const right = Buffer.from(rightHex, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

function passwordMatches(password: string, salt: string, expected: string): boolean {
  try {
    const actual = scryptSync(password, salt, 64).toString('hex');
    return safeEqualHex(actual, expected);
  } catch {
    return false;
  }
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function serviceJwt(): string {
  const secret = process.env.HESAB_POSTGREST_JWT_SECRET ?? '';
  if (secret.length < 32) throw new Error('PostgREST service signing key is not configured.');
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = encodeBase64Url(JSON.stringify({ role: 'service_role', iat: now, exp: now + 300 }));
  const unsigned = header + '.' + payload;
  const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
  return unsigned + '.' + signature;
}

function sessionSecret(): string {
  const secret = process.env.HESAB_SESSION_SIGNING_SECRET ?? '';
  if (secret.length < 32) throw new Error('Session signing secret is not configured.');
  return secret;
}

function issueSession(deviceId: DeviceId): { token: string; sessionId: string; expiresAt: string } {
  const sessionId = randomUUID();
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = encodeBase64Url(JSON.stringify({
    sid: sessionId,
    did: deviceId,
    exp: expires,
    v: 1,
  }));
  const signature = createHmac('sha256', sessionSecret()).update(payload).digest('base64url');
  return {
    token: 'hs1.' + payload + '.' + signature,
    sessionId,
    expiresAt: new Date(expires).toISOString(),
  };
}

function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'hs1') return null;
  try {
    const expected = createHmac('sha256', sessionSecret()).update(parts[1]).digest();
    const supplied = Buffer.from(parts[2], 'base64url');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      sid?: unknown; did?: unknown; exp?: unknown; v?: unknown;
    };
    if (payload.v !== 1 || typeof payload.sid !== 'string' ||
        typeof payload.did !== 'string' || !DEVICE_IDS.has(payload.did) ||
        typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) ||
        Date.now() >= payload.exp) return null;
    return { sessionId: payload.sid, deviceId: payload.did as DeviceId };
  } catch {
    return null;
  }
}

function postgrestUrl(): string {
  const base = (process.env.HESAB_POSTGREST_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('PostgREST URL is not configured.');
  return base;
}

async function dbRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + serviceJwt());
  headers.set('Accept', 'application/json');
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(postgrestUrl() + path, {
    ...init,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(12_000),
  });
  const raw = await response.text();
  let parsed: unknown = null;
  if (raw) {
    try { parsed = JSON.parse(raw); } catch { parsed = raw; }
  }
  if (!response.ok) {
    const error = parsed && typeof parsed === 'object' ? parsed as DbErrorBody : {};
    throw new DatabaseError(
      typeof error.message === 'string' ? error.message : 'PostgreSQL request failed.',
      typeof error.code === 'string' ? error.code : undefined,
    );
  }
  return parsed as T;
}

function queryPath(resource: string, values: Record<string, string>): string {
  return resource + '?' + new URLSearchParams(values).toString();
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Pragma', 'no-cache');
}

function sendError(res: Response, status: number, message: string, code?: string): void {
  noStore(res);
  res.status(status).json({ error: message, ...(code ? { code } : {}) });
}

function originAllowed(origin: string): boolean {
  if (!origin) return true;
  const configured = (process.env.HESAB_PUBLIC_ORIGIN ?? '').trim();
  if (configured && origin === configured) return true;
  const hostname = (process.env.HESAB_HOSTNAME ?? '').trim();
  if (hostname && origin === 'https://' + hostname) return true;
  return origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173';
}

function requestIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

async function rpc<T>(name: string, args: JsonRecord): Promise<T> {
  return dbRequest<T>('/rpc/' + name, { method: 'POST', body: JSON.stringify(args) });
}

async function authThrottle(ip: string): Promise<{ ok: boolean; ipHash: string }> {
  const ipHash = sha256(ip);
  const allowed = await rpc<boolean>('hesab_allow_auth_attempt', { p_ip_hash: ipHash });
  return { ok: allowed === true, ipHash };
}

async function createDeviceSession(res: Response, deviceId: DeviceId): Promise<void> {
  const devices = await dbRequest<Array<{ device_id: string; active: boolean; enrolled_at: string | null }>>(
    queryPath('/hesab_devices', {
      select: 'device_id,active,enrolled_at',
      device_id: 'eq.' + deviceId,
      limit: '1',
    }),
  );
  const device = devices[0];
  if (!device?.active) {
    sendError(res, 403, 'این دستگاه مجاز نیست.');
    return;
  }

  const now = new Date().toISOString();
  const session = issueSession(deviceId);
  const inserted = await dbRequest<unknown>('/hesab_device_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      session_id: session.sessionId,
      device_id: deviceId,
      token_hash: sha256(session.token),
      expires_at: session.expiresAt,
    }),
  });

  await dbRequest<unknown>(queryPath('/hesab_device_sessions', {
    device_id: 'eq.' + deviceId,
    revoked_at: 'is.null',
    session_id: 'neq.' + session.sessionId,
  }), {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ revoked_at: now }),
  });

  await dbRequest<unknown>(queryPath('/hesab_devices', { device_id: 'eq.' + deviceId }), {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      enrolled_at: device.enrolled_at ?? now,
      last_seen_at: now,
    }),
  });

  await dbRequest<unknown>('/hesab_audit_events', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      device_id: deviceId,
      action: 'session_created',
      entity_key: deviceId,
      metadata: { device_label: DEVICE_LABELS[deviceId] },
    }),
  });

  void inserted;
  noStore(res);
  res.json({
    success: true,
    session_token: session.token,
    expires_at: session.expiresAt,
    device_id: deviceId,
    device_label: DEVICE_LABELS[deviceId],
  });
}

async function resolveSession(req: Request): Promise<SessionClaims | null> {
  const authorization = req.get('authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return null;
  const token = authorization.slice(7).trim();
  if (!token || token.length > 4096) return null;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;

  const activeDevices = await dbRequest<Array<{ device_id: string }>>(queryPath('/hesab_devices', {
    select: 'device_id',
    device_id: 'eq.' + parsed.deviceId,
    active: 'eq.true',
    limit: '1',
  }));
  if (!activeDevices.length) {
    await dbRequest<unknown>(queryPath('/hesab_device_sessions', {
      device_id: 'eq.' + parsed.deviceId,
      revoked_at: 'is.null',
    }), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ revoked_at: new Date().toISOString() }),
    });
    return null;
  }

  const sessions = await dbRequest<Array<{ session_id: string }>>(queryPath('/hesab_device_sessions', {
    select: 'session_id',
    session_id: 'eq.' + parsed.sessionId,
    device_id: 'eq.' + parsed.deviceId,
    token_hash: 'eq.' + sha256(token),
    revoked_at: 'is.null',
    expires_at: 'gt.' + new Date().toISOString(),
    limit: '1',
  }));
  if (!sessions.length) return null;

  const now = new Date().toISOString();
  await Promise.all([
    dbRequest<unknown>(queryPath('/hesab_device_sessions', { session_id: 'eq.' + parsed.sessionId }), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ last_seen_at: now }),
    }),
    dbRequest<unknown>(queryPath('/hesab_devices', { device_id: 'eq.' + parsed.deviceId }), {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ last_seen_at: now }),
    }),
  ]);
  return parsed;
}

async function handleSharedApi(req: Request, res: Response): Promise<void> {
  noStore(res);
  const origin = req.get('origin') ?? '';
  if (!originAllowed(origin)) {
    sendError(res, 403, 'Origin is not allowed.');
    return;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, apikey');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    sendError(res, 405, 'Method not allowed.');
    return;
  }
  const body = req.body as unknown;
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_REQUEST_BYTES) {
    sendError(res, 400, 'درخواست نامعتبر یا بیش از اندازه مجاز است.');
    return;
  }

  try {
    const action = String((body as JsonRecord).action ?? '');
    if (action === 'setup' || action === 'login') {
      const deviceId = String((body as JsonRecord).device_id ?? '');
      const password = typeof (body as JsonRecord).password === 'string'
        ? (body as JsonRecord).password as string : '';
      if (!DEVICE_IDS.has(deviceId)) {
        sendError(res, 400, 'دستگاه انتخاب‌شده معتبر نیست.');
        return;
      }
      if (password.length < 8 || password.length > 128) {
        sendError(res, 400, 'رمز مشترک باید بین ۸ تا ۱۲۸ نویسه باشد.');
        return;
      }

      const throttle = await authThrottle(requestIp(req));
      if (!throttle.ok) {
        sendError(res, 429, 'تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید.');
        return;
      }

      const configs = await dbRequest<WorkspaceConfig[]>(queryPath('/hesab_workspace_config', {
        select: 'setup_completed,bootstrap_token_hash,shared_password_salt,shared_password_hash',
        singleton: 'eq.true',
        limit: '1',
      }));
      const config = configs[0];
      if (!config) {
        sendError(res, 503, 'تنظیمات پایگاه داده در دسترس نیست.');
        return;
      }

      if (action === 'setup') {
        if (config.setup_completed || !config.bootstrap_token_hash) {
          sendError(res, 409, 'راه‌اندازی اولیه قبلاً انجام شده است.');
          return;
        }
        const suppliedToken = typeof (body as JsonRecord).bootstrap_token === 'string'
          ? (body as JsonRecord).bootstrap_token as string : '';
        const expectedToken = process.env.HESAB_BOOTSTRAP_TOKEN ?? '';
        if (expectedToken.length < 32 || !suppliedToken ||
            !safeEqualHex(sha256(suppliedToken), sha256(expectedToken)) ||
            !safeEqualHex(sha256(suppliedToken), config.bootstrap_token_hash)) {
          sendError(res, 403, 'مجوز راه‌اندازی اولیه معتبر نیست.');
          return;
        }
        const salt = randomBytes(16).toString('hex');
        const passwordHash = scryptSync(password, salt, 64).toString('hex');
        const initialized = await rpc<boolean>('hesab_initialize_shared_password_once', {
          p_bootstrap_token_hash: sha256(suppliedToken),
          p_salt: salt,
          p_password_hash: passwordHash,
          p_device_id: deviceId,
        });
        if (initialized !== true) {
          sendError(res, 409, 'راه‌اندازی رمز مشترک انجام نشد.');
          return;
        }
      } else {
        if (!config.setup_completed || !config.shared_password_salt || !config.shared_password_hash) {
          sendError(res, 428, 'ابتدا راه‌اندازی اولیه را انجام دهید.', 'SETUP_REQUIRED');
          return;
        }
        if (!passwordMatches(password, config.shared_password_salt, config.shared_password_hash)) {
          sendError(res, 401, 'رمز مشترک صحیح نیست.');
          return;
        }
      }

      await rpc<unknown>('hesab_clear_auth_attempt', { p_ip_hash: throttle.ipHash });
      await createDeviceSession(res, deviceId as DeviceId);
      return;
    }

    const session = await resolveSession(req);
    if (!session) {
      sendError(res, 401, 'نشست معتبر نیست؛ دوباره وارد شوید.', 'SESSION_INVALID');
      return;
    }

    if (action === 'logout') {
      const now = new Date().toISOString();
      await dbRequest<unknown>(queryPath('/hesab_device_sessions', {
        session_id: 'eq.' + session.sessionId,
      }), {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ revoked_at: now }),
      });
      await dbRequest<unknown>('/hesab_audit_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ device_id: session.deviceId, action: 'session_revoked' }),
      });
      res.json({ success: true });
      return;
    }

    if (action === 'snapshot') {
      const [records, events] = await Promise.all([
        dbRequest<Array<JsonRecord>>(queryPath('/hesab_records', {
          select: 'record_key,record_data,version,updated_by_device,updated_at,deleted_at',
        })),
        dbRequest<Array<{ event_id: number }>>(queryPath('/hesab_change_events', {
          select: 'event_id',
          order: 'event_id.desc',
          limit: '1',
        })),
      ]);
      res.json({ success: true, records, latest_event_id: events[0]?.event_id ?? 0 });
      return;
    }

    if (action === 'pull') {
      const cursor = Number((body as JsonRecord).cursor ?? 0);
      if (!Number.isSafeInteger(cursor) || cursor < 0) {
        sendError(res, 400, 'نشانگر همگام‌سازی نامعتبر است.');
        return;
      }
      const [oldestRows, latestRows] = await Promise.all([
        dbRequest<Array<{ event_id: number }>>(queryPath('/hesab_change_events', {
          select: 'event_id', order: 'event_id.asc', limit: '1',
        })),
        dbRequest<Array<{ event_id: number }>>(queryPath('/hesab_change_events', {
          select: 'event_id', order: 'event_id.desc', limit: '1',
        })),
      ]);
      const oldest = Number(oldestRows[0]?.event_id ?? 0);
      const latestRetained = Number(latestRows[0]?.event_id ?? 0);
      if (oldest > 0 && cursor < oldest - 1) {
        const records = await dbRequest<Array<JsonRecord>>(queryPath('/hesab_records', {
          select: 'record_key,record_data,version,updated_by_device,updated_at,deleted_at',
        }));
        await dbRequest<unknown>('/hesab_sync_cursors?on_conflict=device_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({
            device_id: session.deviceId,
            last_event_id: latestRetained,
            updated_at: new Date().toISOString(),
          }),
        });
        res.json({
          success: true, reset_required: true, records, changes: [],
          cursor: latestRetained, has_more: false,
        });
        return;
      }

      const changes = await dbRequest<Array<JsonRecord>>(queryPath('/hesab_change_events', {
        select: 'event_id,operation_id,record_key,record_version,device_id,event_type,record_data,created_at',
        event_id: 'gt.' + cursor,
        order: 'event_id.asc',
        limit: '500',
      }));
      const latest = changes.length
        ? Number(changes[changes.length - 1].event_id)
        : Math.max(cursor, latestRetained);
      await dbRequest<unknown>('/hesab_sync_cursors?on_conflict=device_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          device_id: session.deviceId,
          last_event_id: latest,
          updated_at: new Date().toISOString(),
        }),
      });
      res.json({
        success: true,
        reset_required: false,
        changes,
        cursor: latest,
        has_more: changes.length === 500,
      });
      return;
    }

    if (action === 'apply') {
      const operationId = String((body as JsonRecord).operation_id ?? '');
      const changes = (body as JsonRecord).changes;
      if (!OPERATION_ID.test(operationId) || !Array.isArray(changes) ||
          changes.length < 1 || changes.length > 100) {
        sendError(res, 400, 'بسته تغییرات نامعتبر است.');
        return;
      }
      let result: JsonRecord;
      try {
        result = await rpc<JsonRecord>('hesab_apply_record_batch', {
          p_device_id: session.deviceId,
          p_operation_id: operationId,
          p_changes: changes,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        const terminalErrors: Record<string, { message: string; code: string }> = {
          HESAB_LEGACY_RECEIPT_UNVERIFIABLE: {
            message: 'رسید قدیمی این عملیات قابل راستی‌آزمایی نیست. بستهٔ محلی حفظ شده و برای بازیابی امن به رسیدگی نیاز دارد.',
            code: 'LEGACY_RECEIPT_UNVERIFIABLE',
          },
          HESAB_IDEMPOTENCY_KEY_REUSED: {
            message: 'شناسهٔ عملیات قبلاً با محتوای متفاوت استفاده شده است. بستهٔ محلی حفظ شده و همگام‌سازی متوقف شد.',
            code: 'IDEMPOTENCY_KEY_REUSED',
          },
          HESAB_OPERATION_DEVICE_MISMATCH: {
            message: 'شناسهٔ عملیات به دستگاه دیگری تعلق دارد. بستهٔ محلی حفظ شده و همگام‌سازی متوقف شد.',
            code: 'OPERATION_DEVICE_MISMATCH',
          },
        };
        const terminal = Object.entries(terminalErrors).find(([key]) => message.includes(key))?.[1];
        if (terminal) {
          sendError(res, 422, terminal.message, terminal.code);
          return;
        }
        throw error;
      }

      if (result.status === 'conflict') {
        await dbRequest<unknown>('/hesab_sync_conflicts', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            operation_id: operationId,
            device_id: session.deviceId,
            record_key: result.record_key,
            expected_version: result.expected_version,
            actual_version: result.actual_version,
          }),
        });
        noStore(res);
        res.status(409).json({ success: false, conflict: result });
        return;
      }
      res.json({ success: true, result });
      return;
    }

    sendError(res, 400, 'عملیات پشتیبانی نمی‌شود.');
  } catch (error) {
    const message = error instanceof DatabaseError ? error.message : '';
    if (message.includes('HESAB_LEGACY_RECEIPT_UNVERIFIABLE')) {
      sendError(res, 422, 'رسید قدیمی عملیات قابل راستی‌آزمایی نیست.', 'LEGACY_RECEIPT_UNVERIFIABLE');
      return;
    }
    console.error('[shared-api] request failed:', error instanceof Error ? error.message : 'unknown error');
    sendError(res, 503, 'سرویس پایگاه داده مشترک موقتاً در دسترس نیست.');
  }
}

export function mountSharedApi(app: Express): void {
  app.post('/functions/v1/hesab-shared-api', (req: Request, res: Response) => {
    void handleSharedApi(req, res);
  });
  app.options('/functions/v1/hesab-shared-api', (req: Request, res: Response) => {
    const origin = req.get('origin') ?? '';
    if (!originAllowed(origin)) {
      res.status(403).end();
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, apikey');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    }
    res.status(204).end();
  });
}

/** Used by the container health check so Caddy is not exposed before PostgREST is ready. */
export async function sharedBackendReady(): Promise<boolean> {
  if (process.env.HESAB_SHARED_BACKEND !== 'postgrest') return true;
  try {
    await dbRequest<unknown>('/');
    return true;
  } catch {
    return false;
  }
}
