import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Buffer } from "node:buffer";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
const ALLOWED_ORIGINS = new Set([
  "https://mehranbakhtarani-gif.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
const DEVICE_IDS = new Set(["mehran_mobile", "ehsan_mobile", "shop_laptop"]);
const DEVICE_LABELS: Record<string, string> = {
  mehran_mobile: "دستگاه مدیر اول",
  ehsan_mobile: "دستگاه مدیر دوم",
  shop_laptop: "دستگاه ناظر پشتیبان",
};
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function headers(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const result: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
  if (ALLOWED_ORIGINS.has(origin)) result["Access-Control-Allow-Origin"] = origin;
  return result;
}
function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers(req), "Content-Type": "application/json; charset=utf-8" },
  });
}
function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function safeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    return left.length === right.length && left.length > 0 && timingSafeEqual(left, right);
  } catch {
    return false;
  }
}
function passwordMatches(password: string, salt: string, expected: string): boolean {
  try {
    const actual = scryptSync(password, salt, 64).toString("hex");
    return safeEqualHex(actual, expected);
  } catch {
    return false;
  }
}
function issueSession(deviceId: string): { token: string; sessionId: string; expiresAt: string } {
  const sessionId = crypto.randomUUID();
  const expires = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sid: sessionId, did: deviceId, exp: expires, v: 1 })).toString("base64url");
  const signature = createHmac("sha256", SERVICE_KEY).update(payload).digest("base64url");
  return { token: "hs1." + payload + "." + signature, sessionId, expiresAt: new Date(expires).toISOString() };
}
function verifySessionToken(token: string): { sessionId: string; deviceId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "hs1") return null;
  try {
    const expected = createHmac("sha256", SERVICE_KEY).update(parts[1]).digest();
    const supplied = Buffer.from(parts[2], "base64url");
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (payload.v !== 1 || typeof payload.sid !== "string" || typeof payload.did !== "string" ||
        !DEVICE_IDS.has(payload.did) || !Number.isFinite(payload.exp) || Date.now() >= payload.exp) return null;
    return { sessionId: payload.sid, deviceId: payload.did };
  } catch {
    return null;
  }
}
async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 30_000_000) return null;
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    if (JSON.stringify(value).length > 30_000_000) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}
async function authThrottle(req: Request): Promise<{ ok: boolean; ipHash: string }> {
  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  if (!ip || ip.length > 128) return { ok: false, ipHash: "" };
  const ipHash = sha256(ip);
  const { data, error } = await admin.rpc("hesab_allow_auth_attempt", { p_ip_hash: ipHash });
  return { ok: !error && data === true, ipHash };
}
async function createDeviceSession(req: Request, deviceId: string): Promise<Response> {
  const device = await admin.from("hesab_devices").select("device_id,active,enrolled_at").eq("device_id", deviceId).maybeSingle();
  if (device.error || !device.data?.active) return json(req, { error: "این دستگاه مجاز نیست." }, 403);
  const now = new Date().toISOString();
  const update = await admin.from("hesab_devices").update({
    enrolled_at: device.data.enrolled_at ?? now,
    last_seen_at: now,
  }).eq("device_id", deviceId);
  if (update.error) return json(req, { error: "ثبت دستگاه انجام نشد." }, 500);

  // One active browser session per named device slot; do not issue a replacement
  // unless revoking the previous session succeeded.
  const revokedSessions = await admin.from("hesab_device_sessions")
    .update({ revoked_at: now }).eq("device_id", deviceId).is("revoked_at", null);
  if (revokedSessions.error) {
    return json(req, { error: "لغو نشست قبلی این دستگاه انجام نشد؛ ورود جدید صادر نشد." }, 500);
  }
  const session = issueSession(deviceId);
  const inserted = await admin.from("hesab_device_sessions").insert({
    session_id: session.sessionId,
    device_id: deviceId,
    token_hash: sha256(session.token),
    expires_at: session.expiresAt,
  });
  if (inserted.error) return json(req, { error: "ساخت نشست امن انجام نشد." }, 500);
  await admin.from("hesab_audit_events").insert({
    device_id: deviceId,
    action: "session_created",
    entity_key: deviceId,
    metadata: { device_label: DEVICE_LABELS[deviceId] },
  });
  return json(req, {
    success: true,
    session_token: session.token,
    expires_at: session.expiresAt,
    device_id: deviceId,
    device_label: DEVICE_LABELS[deviceId],
  });
}
async function resolveSession(req: Request): Promise<{ sessionId: string; deviceId: string; token: string } | null> {
  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (!token || token.length > 4096) return null;
  const parsed = verifySessionToken(token);
  if (!parsed) return null;
  const session = await admin.from("hesab_device_sessions")
    .select("session_id,device_id,expires_at,revoked_at")
    .eq("session_id", parsed.sessionId)
    .eq("device_id", parsed.deviceId)
    .eq("token_hash", sha256(token))
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (session.error || !session.data) return null;
  await admin.from("hesab_device_sessions").update({ last_seen_at: new Date().toISOString() }).eq("session_id", parsed.sessionId);
  await admin.from("hesab_devices").update({ last_seen_at: new Date().toISOString() }).eq("device_id", parsed.deviceId);
  return { ...parsed, token };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json(req, { error: "سرویس همگام‌سازی پیکربندی نشده است." }, 503);
  const origin = req.headers.get("origin") ?? "";
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(req, { error: "Origin is not allowed." }, 403);
  const body = await readJson(req);
  if (!body) return json(req, { error: "درخواست نامعتبر است." }, 400);
  const action = String(body.action ?? "");

  if (action === "setup" || action === "login") {
    const deviceId = String(body.device_id ?? "");
    const password = typeof body.password === "string" ? body.password : "";
    if (!DEVICE_IDS.has(deviceId)) return json(req, { error: "دستگاه انتخاب‌شده معتبر نیست." }, 400);
    if (password.length < 8 || password.length > 128) return json(req, { error: "رمز مشترک باید بین ۸ تا ۱۲۸ نویسه باشد." }, 400);
    const throttle = await authThrottle(req);
    if (!throttle.ok) return json(req, { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره تلاش کنید." }, 429);

    const config = await admin.from("hesab_workspace_config")
      .select("setup_completed,bootstrap_token_hash,shared_password_salt,shared_password_hash")
      .eq("singleton", true).single();
    if (config.error || !config.data) return json(req, { error: "تنظیمات پایگاه داده در دسترس نیست." }, 503);

    if (action === "setup") {
      if (config.data.setup_completed || !config.data.bootstrap_token_hash) {
        return json(req, { error: "راه‌اندازی اولیه قبلاً انجام شده است." }, 409);
      }
      // The one-time bootstrap secret is configured only as an Edge Function secret.
      // Never allow an unauthenticated caller to claim a fresh workspace without it.
      const bootstrapToken = typeof body.bootstrap_token === "string" ? body.bootstrap_token : "";
      const expectedBootstrapToken = Deno.env.get("HESAB_BOOTSTRAP_TOKEN") ?? "";
      if (!expectedBootstrapToken ||
          !bootstrapToken ||
          !safeEqualHex(sha256(bootstrapToken), sha256(expectedBootstrapToken)) ||
          !safeEqualHex(sha256(bootstrapToken), String(config.data.bootstrap_token_hash ?? ""))) {
        return json(req, { error: "مجوز راه‌اندازی اولیه معتبر نیست." }, 403);
      }
      // The database atomically permits the first successful setup only once.
      const salt = randomBytes(16).toString("hex");
      const passwordHash = scryptSync(password, salt, 64).toString("hex");
      const initialized = await admin.rpc("hesab_initialize_shared_password_once", {
        p_bootstrap_token_hash: sha256(bootstrapToken),
        p_salt: salt,
        p_password_hash: passwordHash,
      });
      if (initialized.error || initialized.data !== true) return json(req, { error: "راه‌اندازی رمز مشترک انجام نشد." }, 409);
    } else {
      if (!config.data.setup_completed || !config.data.shared_password_salt || !config.data.shared_password_hash) {
        return json(req, { error: "ابتدا راه‌اندازی اولیه را انجام دهید.", code: "SETUP_REQUIRED" }, 428);
      }
      if (!passwordMatches(password, config.data.shared_password_salt, config.data.shared_password_hash)) {
        return json(req, { error: "رمز مشترک صحیح نیست." }, 401);
      }
    }
    await admin.rpc("hesab_clear_auth_attempt", { p_ip_hash: throttle.ipHash });
    return await createDeviceSession(req, deviceId);
  }

  const session = await resolveSession(req);
  if (!session) return json(req, { error: "نشست معتبر نیست؛ دوباره وارد شوید.", code: "SESSION_INVALID" }, 401);

  if (action === "logout") {
    const revoked = await admin.from("hesab_device_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("session_id", session.sessionId)
      .eq("device_id", session.deviceId)
      .is("revoked_at", null);
    if (revoked.error) {
      return json(req, { error: "لغو نشست در سرور انجام نشد؛ دوباره تلاش کنید.", code: "SESSION_REVOKE_FAILED" }, 500);
    }
    // Revocation is authoritative. Audit insertion is best-effort so an audit-table
    // outage cannot turn a successfully revoked session into a misleading logout failure.
    await admin.from("hesab_audit_events").insert({ device_id: session.deviceId, action: "session_revoked" });
    return json(req, { success: true });
  }

  if (action === "backup_upload") {
    const envelope = body.envelope;
    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
      return json(req, { error: "ساختار پشتیبان رمزگذاری‌شده معتبر نیست." }, 400);
    }
    const value = envelope as Record<string, unknown>;
    if (value.format !== "BILLION_HESAB_ENC_V1" || value.alg !== "AES-GCM-PBKDF2" ||
        typeof value.salt !== "string" || value.salt.length > 128 ||
        typeof value.iv !== "string" || value.iv.length > 64 ||
        typeof value.ciphertext !== "string" || value.ciphertext.length < 32 ||
        value.ciphertext.length > 24_000_000 ||
        typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt)) ||
        !Number.isInteger(value.iterations) || Number(value.iterations) < 60_000 || Number(value.iterations) > 1_000_000) {
      return json(req, { error: "فقط envelope معتبر AES-GCM برای ذخیره ابری پذیرفته می‌شود." }, 400);
    }
    const serialized = JSON.stringify(value);
    const uploaded = await admin.storage.from("hesab-encrypted-backups").upload(
      "workspace/latest.json",
      serialized,
      { contentType: "application/json", cacheControl: "0", upsert: true },
    );
    if (uploaded.error) return json(req, { error: "ذخیرهٔ پشتیبان رمزگذاری‌شده در فضای ابری انجام نشد." }, 500);
    await admin.from("hesab_audit_events").insert({
      device_id: session.deviceId,
      action: "encrypted_backup_uploaded",
      entity_key: "workspace/latest.json",
      metadata: { size_bytes: new TextEncoder().encode(serialized).byteLength, algorithm: "AES-GCM-PBKDF2" },
    });
    return json(req, {
      success: true,
      stored_at: new Date().toISOString(),
      size_bytes: new TextEncoder().encode(serialized).byteLength,
    });
  }

  if (action === "backup_download") {
    const downloaded = await admin.storage.from("hesab-encrypted-backups").download("workspace/latest.json");
    if (downloaded.error || !downloaded.data) {
      return json(req, { error: "هنوز پشتیبان ابری در دسترس نیست." }, 404);
    }
    const raw = await downloaded.data.text();
    if (raw.length > 30_000_000) return json(req, { error: "حجم پشتیبان ابری از حد مجاز بیشتر است." }, 413);
    let envelope: unknown;
    try { envelope = JSON.parse(raw); } catch { return json(req, { error: "فایل پشتیبان ابری مخدوش است." }, 500); }
    if (!envelope || typeof envelope !== "object" ||
        (envelope as Record<string, unknown>).format !== "BILLION_HESAB_ENC_V1" ||
        (envelope as Record<string, unknown>).alg !== "AES-GCM-PBKDF2" ||
        typeof (envelope as Record<string, unknown>).salt !== "string" ||
        typeof (envelope as Record<string, unknown>).iv !== "string" ||
        typeof (envelope as Record<string, unknown>).ciphertext !== "string" ||
        ((envelope as Record<string, unknown>).ciphertext as string).length > 24_000_000 ||
        typeof (envelope as Record<string, unknown>).createdAt !== "string" ||
        !Number.isInteger((envelope as Record<string, unknown>).iterations) ||
        Number((envelope as Record<string, unknown>).iterations) < 60_000 ||
        Number((envelope as Record<string, unknown>).iterations) > 1_000_000) {
      return json(req, { error: "فایل ذخیره‌شده پشتیبان رمزگذاری‌شده معتبر نیست." }, 500);
    }
    await admin.from("hesab_audit_events").insert({
      device_id: session.deviceId,
      action: "encrypted_backup_downloaded",
      entity_key: "workspace/latest.json",
      metadata: { algorithm: "AES-GCM-PBKDF2" },
    });
    return json(req, { success: true, envelope });
  }

  if (action === "snapshot" || action === "pull" || action === "apply") {
    return json(req, { error: "همگام‌سازی زندهٔ ابری غیرفعال است؛ همگام‌سازی فقط مستقیم P2P انجام می‌شود.", code: "LIVE_SYNC_DISABLED" }, 410);
  }

  return json(req, { error: "عملیات پشتیبانی نمی‌شود." }, 400);
});