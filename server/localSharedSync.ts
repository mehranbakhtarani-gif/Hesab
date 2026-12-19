import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';

const DEVICE_IDS = new Set(['mehran_mobile', 'ehsan_mobile', 'shop_laptop']);
const DEVICE_LABELS: Record<string, string> = {
  mehran_mobile: 'موبایل مهران',
  ehsan_mobile: 'موبایل احسان',
  shop_laptop: 'لپ‌تاپ مغازه',
};
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REST_URL = (process.env.HESAB_SHARED_DATABASE_REST_URL || '').replace(/\/$/, '');
const JWT_SECRET = process.env.HESAB_JWT_SECRET || '';
const SESSION_SECRET = process.env.HESAB_SESSION_SECRET || '';
const ALLOWED_ORIGINS = new Set(
  (process.env.HESAB_SHARED_ALLOWED_ORIGINS ||
    'https://mehranbakhtarani-gif.github.io,http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((value) => value.trim()).filter(Boolean),
);

type JsonObject = Record<string, unknown>;
type SessionClaims = { sessionId: string; deviceId: string };

class DatabaseError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DatabaseError';
    this.status = status;
  }
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function safeEqualHex(left: string, right: string): boolean {
  try {
    const a = Buffer.from(left, 'hex');
    const b = Buffer.from(right, 'hex');
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
function serviceJwt(): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({ role: 'service_role', iat: now, exp: now + 60 });
  const unsigned = header + '.' + payload;
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(unsigned).digest('base64url');
  return unsigned + '.' + signature;
}
async function dbRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!REST_URL || JWT_SECRET.length < 32) throw new DatabaseError('Local shared database is not configured.', 503);
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + serviceJwt());
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (!headers.has('Prefer')) headers.set('Prefer', 'return=representation');
  const response = await fetch(REST_URL + path, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  const raw = await response.text();
  let value: unknown = null;
  try { value = raw ? JSON.parse(raw) : null; } catch { value = raw; }
  if (!response.ok) {
    const message = value && typeof value === 'object' && 'message' in value
      ? String((value as { message: unknown }).message)
      : 'Local database request failed.';
    throw new DatabaseError(message, response.status);
  }
  return value as T;
}
async function dbRpc<T>(name: string, args: JsonObject): Promise<T> {
  return dbRequest<T>('/rpc/' + name, { method: 'POST', body: JSON.stringify(args) });
}
function send(_req: Request, res: Response, body: unknown, status = 200): void {
  res.status(status).json(body);
}
function cors(req: Request, res: Response): boolean {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, apikey, x-client-info');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (origin) {
    if (!ALLOWED_ORIGINS.has(origin)) return false;
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  return true;
}
function issueSession(deviceId: string): { token: string; sessionId: string; expiresAt: string } {
  const sessionId = crypto.randomUUID();
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sid: sessionId, did: deviceId, exp: expires, v: 1 })).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: 'hs1.' + payload + '.' + signature, sessionId, expiresAt: new Date(expires).toISOString() };
}
function verifySession(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'hs1') return null;
  try {
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(parts[1]).digest();
    const supplied = Buffer.from(parts[2], 'base64url');
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
    const value = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
    if (value.v !== 1 || typeof value.sid !== 'string' || typeof value.did !== 'string' ||
        !DEVICE_IDS.has(value.did) || typeof value.exp !== 'number' || Date.now() >= value.exp) return null;
    return { sessionId: value.sid, deviceId: value.did };
  } catch { return null; }
}
async function authenticatedSession(req: Request): Promise<SessionClaims | null> {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const claims = verifySession(token);
  if (!claims) return null;
  const rows = await dbRequest<Array<{
    session_id: string; device_id: string; token_hash: string; expires_at: string; revoked_at: string | null;
  }>>('/hesab_device_sessions?session_id=eq.' + encodeURIComponent(claims.sessionId) +
    '&select=session_id,device_id,token_hash,expires_at,revoked_at&limit=1');
  const row = rows[0];
  if (!row || row.device_id !== claims.deviceId || row.revoked_at ||
      Date.parse(row.expires_at) <= Date.now() || !safeEqualHex(row.token_hash, sha256(token))) return null;
  const now = new Date().toISOString();
  await Promise.all([
    dbRequest('/hesab_device_sessions?session_id=eq.' + encodeURIComponent(claims.sessionId), {
      method: 'PATCH', body: JSON.stringify({ last_seen_at: now }),
    }),
    dbRequest('/hesab_devices?device_id=eq.' + encodeURIComponent(claims.deviceId), {
      method: 'PATCH', body: JSON.stringify({ last_seen_at: now }),
    }),
  ]);
  return claims;
}
async function createSession(deviceId: string, req: Request, res: Response): Promise<void> {
  const devices = await dbRequest<Array<{ device_id: string; active: boolean; enrolled_at: string | null }>>(
    '/hesab_devices?device_id=eq.' + encodeURIComponent(deviceId) + '&select=device_id,active,enrolled_at&limit=1',
  );
  const device = devices[0];
  if (!device?.active) return send(req, res, { error: 'این دستگاه مجاز نیست.' }, 403);
  const now = new Date().toISOString();
  await dbRequest('/hesab_devices?device_id=eq.' + encodeURIComponent(deviceId), {
    method: 'PATCH', body: JSON.stringify({ enrolled_at: device.enrolled_at || now, last_seen_at: now }),
  });
  await dbRequest('/hesab_device_sessions?device_id=eq.' + encodeURIComponent(deviceId) + '&revoked_at=is.null', {
    method: 'PATCH', body: JSON.stringify({ revoked_at: now }),
  });
  const session = issueSession(deviceId);
  await dbRequest('/hesab_device_sessions', {
    method: 'POST',
    body: JSON.stringify({
      session_id: session.sessionId, device_id: deviceId, token_hash: sha256(session.token), expires_at: session.expiresAt,
    }),
  });
  await dbRequest('/hesab_audit_events', {
    method: 'POST',
    body: JSON.stringify({ device_id: deviceId, action: 'session_created', entity_key: deviceId,
      metadata: { device_label: DEVICE_LABELS[deviceId] } }),
  });
  send(req, res, { success: true, session_token: session.token, expires_at: session.expiresAt,
    device_id: deviceId, device_label: DEVICE_LABELS[deviceId] });
}
function validBody(value: unknown): value is JsonObject {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  // Caddy appends the actual peer address to X-Forwarded-For. Use the last
  // hop so a client-supplied leading value cannot evade the per-IP auth limit.
  const chain = typeof forwarded === 'string' ? forwarded.split(',').map((value) => value.trim()).filter(Boolean) : [];
  const raw = chain.length ? chain[chain.length - 1] : req.ip || req.socket.remoteAddress || '';
  return raw.slice(0, 128);
}

export function mountLocalSharedSyncApi(app: Express): void {
  app.options('/api/shared-sync', (req, res) => {
    if (!cors(req, res)) return send(req, res, { error: 'Origin is not allowed.' }, 403);
    res.status(204).end();
  });
  app.post('/api/shared-sync', async (req: Request, res: Response) => {
    if (!cors(req, res)) return send(req, res, { error: 'Origin is not allowed.' }, 403);
    if (!REST_URL || JWT_SECRET.length < 32 || SESSION_SECRET.length < 32) {
      return send(req, res, { error: 'سرویس پایگاه داده محلی پیکربندی نشده است.' }, 503);
    }
    if (!validBody(req.body)) return send(req, res, { error: 'درخواست نامعتبر است.' }, 400);
    const body = req.body;
    if (Buffer.byteLength(JSON.stringify(body)) > 2_500_000) return send(req, res, { error: 'حجم درخواست بیش از حد مجاز است.' }, 413);
    const action = String(body.action || '');
    try {
      if (action === 'setup' || action === 'login') {
        const deviceId = String(body.device_id || '');
        const password = String(body.password || '');
        if (!DEVICE_IDS.has(deviceId)) return send(req, res, { error: 'دستگاه انتخاب‌شده معتبر نیست.' }, 400);
        if (password.length < 8 || password.length > 128) return send(req, res, { error: 'رمز مشترک باید بین ۸ تا ۱۲۸ نویسه باشد.' }, 400);
        const ipHash = sha256(clientIp(req));
        const allowed = await dbRpc<boolean>('hesab_allow_auth_attempt', { p_ip_hash: ipHash });
        if (!allowed) return send(req, res, { error: 'تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید.' }, 429);
        const configs = await dbRequest<Array<{
          setup_completed: boolean; bootstrap_token_hash: string | null; shared_password_salt: string | null;
          shared_password_hash: string | null;
        }>>('/hesab_workspace_config?singleton=eq.true&select=setup_completed,bootstrap_token_hash,shared_password_salt,shared_password_hash&limit=1');
        const config = configs[0];
        if (!config) return send(req, res, { error: 'تنظیمات پایگاه داده در دسترس نیست.' }, 503);
        if (action === 'setup') {
          const bootstrap = String(body.bootstrap_token || '');
          const expected = process.env.HESAB_BOOTSTRAP_TOKEN || '';
          if (config.setup_completed || !config.bootstrap_token_hash || !expected ||
              !safeEqualHex(sha256(bootstrap), sha256(expected)) ||
              !safeEqualHex(sha256(bootstrap), config.bootstrap_token_hash)) {
            return send(req, res, { error: 'مجوز راه‌اندازی اولیه معتبر نیست.' }, 403);
          }
          const salt = crypto.randomBytes(16).toString('hex');
          const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');
          const initialized = await dbRpc<boolean>('hesab_initialize_shared_password_once', {
            p_bootstrap_token_hash: sha256(bootstrap), p_salt: salt, p_password_hash: passwordHash,
          });
          if (initialized !== true) return send(req, res, { error: 'راه‌اندازی رمز مشترک انجام نشد.' }, 409);
        } else {
          if (!config.setup_completed || !config.shared_password_salt || !config.shared_password_hash) {
            return send(req, res, { error: 'ابتدا راه‌اندازی اولیه را انجام دهید.', code: 'SETUP_REQUIRED' }, 428);
          }
          const actual = crypto.scryptSync(password, config.shared_password_salt, 64).toString('hex');
          if (!safeEqualHex(actual, config.shared_password_hash)) {
            return send(req, res, { error: 'رمز مشترک صحیح نیست.' }, 401);
          }
        }
        await dbRpc('hesab_clear_auth_attempt', { p_ip_hash: ipHash });
        return await createSession(deviceId, req, res);
      }

      const session = await authenticatedSession(req);
      if (!session) return send(req, res, { error: 'نشست معتبر نیست؛ دوباره وارد شوید.', code: 'SESSION_INVALID' }, 401);
      if (action === 'logout') {
        await dbRequest('/hesab_device_sessions?session_id=eq.' + encodeURIComponent(session.sessionId), {
          method: 'PATCH', body: JSON.stringify({ revoked_at: new Date().toISOString() }),
        });
        await dbRequest('/hesab_audit_events', {
          method: 'POST', body: JSON.stringify({ device_id: session.deviceId, action: 'session_revoked' }),
        });
        return send(req, res, { success: true });
      }
      if (action === 'snapshot') {
        const [records, events] = await Promise.all([
          dbRequest<unknown[]>('/hesab_records?select=record_key,record_data,version,updated_by_device,updated_at,deleted_at&order=record_key.asc'),
          dbRequest<Array<{ event_id: number }>>('/hesab_change_events?select=event_id&order=event_id.desc&limit=1'),
        ]);
        return send(req, res, { success: true, records, latest_event_id: events[0]?.event_id ?? 0 });
      }
      if (action === 'pull') {
        const cursor = Number(body.cursor ?? 0);
        if (!Number.isSafeInteger(cursor) || cursor < 0) return send(req, res, { error: 'نشانگر همگام‌سازی نامعتبر است.' }, 400);
        const [oldestRows, latestRows] = await Promise.all([
          dbRequest<Array<{ event_id: number }>>('/hesab_change_events?select=event_id&order=event_id.asc&limit=1'),
          dbRequest<Array<{ event_id: number }>>('/hesab_change_events?select=event_id&order=event_id.desc&limit=1'),
        ]);
        const oldest = oldestRows[0]?.event_id ?? 0;
        const latest = latestRows[0]?.event_id ?? 0;
        if (oldest > 0 && cursor < oldest - 1) {
          const records = await dbRequest<unknown[]>('/hesab_records?select=record_key,record_data,version,updated_by_device,updated_at,deleted_at&order=record_key.asc');
          await dbRequest('/hesab_sync_cursors?on_conflict=device_id', {
            method: 'POST', body: JSON.stringify({ device_id: session.deviceId, last_event_id: latest, updated_at: new Date().toISOString() }),
            headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          });
          return send(req, res, { success: true, reset_required: true, records, changes: [], cursor: latest, has_more: false });
        }
        const changes = await dbRequest<Array<{ event_id: number }>>(
          '/hesab_change_events?select=event_id,operation_id,record_key,record_version,device_id,event_type,record_data,created_at&event_id=gt.' +
          cursor + '&order=event_id.asc&limit=500',
        );
        const nextCursor = changes.length ? changes[changes.length - 1].event_id : Math.max(cursor, latest);
        await dbRequest('/hesab_sync_cursors?on_conflict=device_id', {
          method: 'POST', body: JSON.stringify({ device_id: session.deviceId, last_event_id: nextCursor, updated_at: new Date().toISOString() }),
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        });
        return send(req, res, { success: true, reset_required: false, changes, cursor: nextCursor, has_more: changes.length === 500 });
      }
      if (action === 'apply') {
        const operationId = String(body.operation_id || '');
        const changes = body.changes;
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89abAB][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId) ||
            !Array.isArray(changes) || changes.length < 1 || changes.length > 100) {
          return send(req, res, { error: 'بسته تغییرات نامعتبر است.' }, 400);
        }
        let result: JsonObject;
        try {
          result = await dbRpc<JsonObject>('hesab_apply_record_batch', {
            p_device_id: session.deviceId, p_operation_id: operationId, p_changes: changes,
          });
        } catch (error) {
          if (error instanceof DatabaseError) {
            const terminal: Record<string, { code: string; message: string }> = {
              HESAB_LEGACY_RECEIPT_UNVERIFIABLE: { code: 'LEGACY_RECEIPT_UNVERIFIABLE', message: 'رسید قدیمی قابل راستی‌آزمایی نیست؛ این بسته باید دستی بررسی شود.' },
              HESAB_IDEMPOTENCY_KEY_REUSED: { code: 'IDEMPOTENCY_KEY_REUSED', message: 'شناسه عملیات قبلاً با محتوای دیگری استفاده شده است.' },
              HESAB_OPERATION_DEVICE_MISMATCH: { code: 'OPERATION_DEVICE_MISMATCH', message: 'شناسه عملیات متعلق به دستگاه دیگری است.' },
            };
            const match = Object.entries(terminal).find(([key]) => error.message.includes(key));
            if (match) return send(req, res, { error: match[1].message, code: match[1].code }, 422);
            if (error.message.includes('HESAB_')) return send(req, res, { error: error.message }, 422);
          }
          throw error;
        }
        if (result.status === 'conflict') {
          await dbRequest('/hesab_sync_conflicts', {
            method: 'POST', body: JSON.stringify({
              operation_id: operationId, device_id: session.deviceId, record_key: result.record_key,
              expected_version: result.expected_version, actual_version: result.actual_version,
            }),
          });
          return send(req, res, { success: false, conflict: result }, 409);
        }
        return send(req, res, { success: true, result });
      }
      return send(req, res, { error: 'عملیات پشتیبانی نمی‌شود.' }, 400);
    } catch (error) {
      console.error('[shared-sync]', error);
      if (error instanceof DatabaseError) return send(req, res, { error: 'ارتباط با پایگاه داده مشترک انجام نشد.' }, 503);
      return send(req, res, { error: 'پردازش درخواست همگام‌سازی انجام نشد.' }, 500);
    }
  });
}
