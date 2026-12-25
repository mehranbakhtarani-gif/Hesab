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
  mehran_mobile: "موبایل مهران",
  ehsan_mobile: "موبایل احسان",
  shop_laptop: "لپ‌تاپ مغازه",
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
async function readJson(req: Request, maxBytes = 2_500_000): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return null;
  try {
    const value = await req.json();
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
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
  // Session replacement, device enrollment and audit receipt are one database transaction.
  // This prevents concurrent logins from leaving multiple active sessions for one device slot.
  const session = issueSession(deviceId);
  const created = await admin.rpc("hesab_create_device_session", {
    p_device_id: deviceId,
    p_session_id: session.sessionId,
    p_token_hash: sha256(session.token),
    p_expires_at: session.expiresAt,
  });
  if (created.error) return json(req, { error: "ساخت نشست امن انجام نشد." }, 500);
  if (created.data !== true) return json(req, { error: "این دستگاه مجاز نیست." }, 403);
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

const CLOUD_BACKUP_BUCKET = "hesab-encrypted-backups";
const CLOUD_BACKUP_MAX_BYTES = 20 * 1024 * 1024;
const CLOUD_BACKUP_MAX_CIPHERTEXT_BYTES = 15 * 1024 * 1024;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function decodeBase64(value: string): Uint8Array | null {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return null;
  try {
    const binary = atob(value);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}
function isAesBackupEnvelope(value: unknown): value is {
  format: "BILLION_HESAB_ENC_V1";
  alg: "AES-GCM-PBKDF2";
  iterations: 60000;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  if (item.format !== "BILLION_HESAB_ENC_V1" || item.alg !== "AES-GCM-PBKDF2" ||
      item.iterations !== 60000 || typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt)) ||
      typeof item.salt !== "string" || typeof item.iv !== "string" || typeof item.ciphertext !== "string") return false;
  const salt = decodeBase64(item.salt);
  const iv = decodeBase64(item.iv);
  const ciphertext = decodeBase64(item.ciphertext);
  return Boolean(salt && salt.length === 16 && iv && iv.length === 12 &&
    ciphertext && ciphertext.length >= 16 && ciphertext.length <= CLOUD_BACKUP_MAX_CIPHERTEXT_BYTES);
}
async function cloudBackupUpload(req: Request, body: Record<string, unknown>, deviceId: string): Promise<Response> {
  const backupId = body.backup_id;
  const envelope = body.envelope;
  if (!isUuid(backupId) || !isAesBackupEnvelope(envelope)) {
    return json(req, { error: "ساختار بکاپ ابری یا الگوریتم رمزگذاری معتبر نیست." }, 400);
  }
  const serialized = JSON.stringify(envelope);
  const bytes = new TextEncoder().encode(serialized);
  if (bytes.length > CLOUD_BACKUP_MAX_BYTES) return json(req, { error: "حجم بکاپ از سقف مجاز بیشتر است." }, 413);
  const digest = sha256(serialized);
  if (typeof body.sha256 !== "string" || !safeEqualHex(digest, body.sha256)) {
    return json(req, { error: "اثر انگشت فایل رمزگذاری‌شده با محتوای ارسالی تطبیق ندارد." }, 400);
  }
  const objectPath = deviceId + "/" + backupId + ".json";
  const uploaded = await admin.storage.from(CLOUD_BACKUP_BUCKET).upload(
    objectPath,
    new Blob([serialized], { type: "application/json" }),
    { contentType: "application/json", upsert: false },
  );
  if (uploaded.error) {
    return json(req, { error: uploaded.error.message.includes("already exists") ? "این شناسهٔ بکاپ قبلاً استفاده شده است." : "بارگذاری فایل رمزگذاری‌شده انجام نشد." }, 409);
  }
  const manifest = await admin.from("hesab_cloud_backups").insert({
    backup_id: backupId,
    device_id: deviceId,
    object_path: objectPath,
    sha256: digest,
    byte_size: bytes.length,
    algorithm: envelope.alg,
    kdf_algorithm: "PBKDF2-SHA256",
    kdf_iterations: 60000,
    salt: envelope.salt,
    iv: envelope.iv,
    format: envelope.format,
  }).select("backup_id,device_id,sha256,byte_size,algorithm,kdf_algorithm,kdf_iterations,salt,iv,format,created_at").single();
  if (manifest.error || !manifest.data) {
    await admin.storage.from(CLOUD_BACKUP_BUCKET).remove([objectPath]);
    return json(req, { error: "ثبت مانیفست بکاپ انجام نشد؛ فایل موقت پاک‌سازی شد." }, 500);
  }
  // Keep the three newest verified restore points across this Hesab workspace.
  // The newly uploaded object is committed before older restore points are pruned.
  const history = await admin.from("hesab_cloud_backups")
    .select("backup_id,object_path")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (history.error) {
    await admin.from("hesab_cloud_backups").update({ deleted_at: new Date().toISOString() }).eq("backup_id", backupId);
    await admin.storage.from(CLOUD_BACKUP_BUCKET).remove([objectPath]);
    return json(req, { error: "فهرست نسخه‌های قبلی برای اعمال نگهداری سه‌نسخه‌ای بررسی نشد؛ بکاپ جدید لغو شد." }, 500);
  }
  const expired = (history.data ?? []).slice(3);
  let retentionWarning = false;
  if (expired.length) {
    const expiredIds = expired.map((item) => item.backup_id);
    const hidden = await admin.from("hesab_cloud_backups")
      .update({ deleted_at: new Date().toISOString() })
      .in("backup_id", expiredIds)
      .is("deleted_at", null);
    if (hidden.error) {
      await admin.from("hesab_cloud_backups").update({ deleted_at: new Date().toISOString() }).eq("backup_id", backupId);
      await admin.storage.from(CLOUD_BACKUP_BUCKET).remove([objectPath]);
      return json(req, { error: "اعمال سیاست نگهداری سه بکاپ آخر ناموفق بود؛ بکاپ جدید لغو شد." }, 500);
    }
    const removed = await admin.storage.from(CLOUD_BACKUP_BUCKET).remove(expired.map((item) => item.object_path));
    if (removed.error) {
      // The old restore points are already hidden. Keep the successful new backup
      // visible and report that private orphan-object cleanup may need maintenance.
      retentionWarning = true;
      await admin.from("hesab_audit_events").insert({
        device_id: deviceId,
        action: "encrypted_cloud_backup_retention_cleanup_pending",
        entity_key: backupId,
        metadata: { expired_backup_count: expired.length },
      });
    }
  }
  await admin.from("hesab_audit_events").insert({
    device_id: deviceId,
    action: "encrypted_cloud_backup_created",
    entity_key: backupId,
    metadata: { byte_size: bytes.length, algorithm: envelope.alg, sha256: digest },
  });
  return json(req, { success: true, backup: manifest.data, retention_warning: retentionWarning }, 201);
}
async function cloudBackupList(req: Request): Promise<Response> {
  const result = await admin.from("hesab_cloud_backups")
    .select("backup_id,device_id,sha256,byte_size,algorithm,kdf_algorithm,kdf_iterations,salt,iv,format,created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (result.error) return json(req, { error: "فهرست بکاپ‌های ابری دریافت نشد." }, 500);
  return json(req, { success: true, backups: result.data ?? [] });
}
async function cloudBackupDownload(req: Request, body: Record<string, unknown>): Promise<Response> {
  if (!isUuid(body.backup_id)) return json(req, { error: "شناسهٔ بکاپ معتبر نیست." }, 400);
  const manifest = await admin.from("hesab_cloud_backups")
    .select("backup_id,object_path,sha256,byte_size,algorithm,kdf_algorithm,kdf_iterations,salt,iv,format")
    .eq("backup_id", body.backup_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (manifest.error || !manifest.data) return json(req, { error: "بکاپ موردنظر پیدا نشد." }, 404);
  const downloaded = await admin.storage.from(CLOUD_BACKUP_BUCKET).download(manifest.data.object_path);
  if (downloaded.error || !downloaded.data) return json(req, { error: "دریافت فایل بکاپ انجام نشد." }, 500);
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  const serialized = new TextDecoder().decode(bytes);
  if (bytes.length !== Number(manifest.data.byte_size) || !safeEqualHex(sha256(serialized), String(manifest.data.sha256))) {
    return json(req, { error: "اعتبارسنجی یکپارچگی بکاپ ابری ناموفق بود؛ فایل تحویل داده نشد." }, 409);
  }
  let envelope: unknown;
  try { envelope = JSON.parse(serialized); } catch { return json(req, { error: "ساختار فایل بکاپ ابری آسیب دیده است." }, 409); }
  if (!isAesBackupEnvelope(envelope)) return json(req, { error: "الگوریتم یا قالب بکاپ ابری پشتیبانی نمی‌شود." }, 409);
  return json(req, { success: true, backup_id: manifest.data.backup_id, envelope });
}
async function cloudBackupDelete(req: Request, body: Record<string, unknown>, deviceId: string): Promise<Response> {
  if (!isUuid(body.backup_id)) return json(req, { error: "شناسهٔ بکاپ معتبر نیست." }, 400);
  const manifest = await admin.from("hesab_cloud_backups")
    .select("backup_id,object_path")
    .eq("backup_id", body.backup_id)
    .eq("device_id", deviceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (manifest.error || !manifest.data) return json(req, { error: "بکاپ موردنظر پیدا نشد یا متعلق به این دستگاه نیست." }, 404);
  const updated = await admin.from("hesab_cloud_backups")
    .update({ deleted_at: new Date().toISOString() })
    .eq("backup_id", body.backup_id)
    .eq("device_id", deviceId)
    .is("deleted_at", null);
  if (updated.error) return json(req, { error: "ثبت حذف بکاپ در مانیفست انجام نشد." }, 500);
  // Hide the restore point before object removal. If Storage deletion fails,
  // the object remains private and can be cleaned up without exposing a broken backup.
  const removed = await admin.storage.from(CLOUD_BACKUP_BUCKET).remove([manifest.data.object_path]);
  if (removed.error) return json(req, { error: "نقطهٔ بازیابی حذف شد اما پاک‌سازی فایل خصوصی نیازمند بررسی است." }, 500);
  await admin.from("hesab_audit_events").insert({
    device_id: deviceId,
    action: "encrypted_cloud_backup_deleted",
    entity_key: String(body.backup_id),
  });
  return json(req, { success: true });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json(req, { error: "سرویس همگام‌سازی پیکربندی نشده است." }, 503);
  const origin = req.headers.get("origin") ?? "";
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(req, { error: "Origin is not allowed." }, 403);
  const body = await readJson(req, 25_000_000);
  if (!body) return json(req, { error: "درخواست نامعتبر است یا از سقف حجم عبور کرده است." }, 400);
  const action = String(body.action ?? "");
  const requestBytes = new TextEncoder().encode(JSON.stringify(body)).length;
  const largePayloadActions = new Set(["cloud_backup_upload", "backup_upload", "bank_reconciliation_apply"]);
  if (!largePayloadActions.has(action) && requestBytes > 2_500_000) {
    return json(req, { error: "حجم درخواست از سقف مجاز بیشتر است." }, 413);
  }
  if (action === "bank_reconciliation_apply" && requestBytes > 15_000_000) {
    return json(req, { error: "حجم گزارش‌های تطبیق بانکی از سقف مجاز بیشتر است." }, 413);
  }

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
    await admin.from("hesab_device_sessions").update({ revoked_at: new Date().toISOString() }).eq("session_id", session.sessionId);
    await admin.from("hesab_audit_events").insert({ device_id: session.deviceId, action: "session_revoked" });
    return json(req, { success: true });
  }

  if (action === "cloud_backup_upload") return await cloudBackupUpload(req, body, session.deviceId);
  if (action === "cloud_backup_list") return await cloudBackupList(req);
  if (action === "cloud_backup_download") return await cloudBackupDownload(req, body);
  if (action === "cloud_backup_delete") return await cloudBackupDelete(req, body, session.deviceId);
  if (action === "bank_reconciliation_apply") {
    const operationId = String(body.operation_id ?? "");
    const sessions = body.sessions;
    if (!isUuid(operationId) || !Array.isArray(sessions) || sessions.length < 1 || sessions.length > 50) {
      return json(req, { error: "بستهٔ همگام‌سازی تطبیق بانکی معتبر نیست.", code: "BANK_BATCH_INVALID" }, 400);
    }
    const payload = { sessions };
    const applied = await admin.rpc("hesab_apply_bank_reconciliation_batch", {
      p_device_id: session.deviceId,
      p_operation_id: operationId,
      p_payload: payload,
    });
    if (applied.error) {
      const message = String(applied.error.message ?? "");
      const known: Record<string, { status: number; code: string; error: string }> = {
        HESAB_BANK_BASELINE_MISMATCH: { status: 409, code: "BANK_BASELINE_MISMATCH", error: "مبنای این گزارش در فضای ابری متفاوت است؛ هیچ نسخه‌ای بازنویسی نشد." },
        HESAB_BANK_EVENT_ID_REUSED: { status: 409, code: "BANK_EVENT_ID_REUSED", error: "شناسهٔ رویداد ممیزی با محتوای دیگری استفاده شده است." },
        HESAB_BANK_OPERATION_ID_REUSED: { status: 409, code: "BANK_OPERATION_ID_REUSED", error: "شناسهٔ عملیات قبلاً با بستهٔ دیگری استفاده شده است." },
        HESAB_BANK_SESSION_INVALID: { status: 422, code: "BANK_SESSION_INVALID", error: "ساختار گزارش تطبیق بانکی معتبر نیست." },
        HESAB_BANK_REVIEW_EVENT_INVALID: { status: 422, code: "BANK_REVIEW_EVENT_INVALID", error: "رویداد بازبینی معتبر نیست." },
        HESAB_BANK_BATCH_INVALID: { status: 400, code: "BANK_BATCH_INVALID", error: "بستهٔ همگام‌سازی معتبر نیست." },
        HESAB_BANK_DEVICE_INVALID: { status: 403, code: "BANK_DEVICE_INVALID", error: "دستگاه برای همگام‌سازی مجاز نیست." },
      };
      const failure = Object.entries(known).find(([key]) => message.includes(key))?.[1];
      if (failure) return json(req, { error: failure.error, code: failure.code }, failure.status);
      return json(req, { error: "ثبت ابری گزارش تطبیق بانکی انجام نشد." }, 500);
    }
    return json(req, { success: true, result: applied.data });
  }

  if (action === "bank_reconciliation_test_cleanup") {
    const sessionId = String(body.session_id ?? "");
    if (!sessionId.startsWith("phase4-live-acceptance-") || sessionId.length > 200) {
      return json(req, { error: "پاک‌سازی فقط برای شناسهٔ تست مصنوعی مجاز است." }, 400);
    }
    const cleaned = await admin.rpc("hesab_cleanup_bank_reconciliation_test_session", {
      p_device_id: session.deviceId,
      p_session_id: sessionId,
    });
    if (cleaned.error) return json(req, { error: "پاک‌سازی نشست مصنوعی همگام‌سازی انجام نشد." }, 500);
    return json(req, { success: true, cleaned: cleaned.data === true });
  }

  if (action === "bank_reconciliation_pull") {
    const cursor = Number(body.cursor ?? 0);
    if (!Number.isSafeInteger(cursor) || cursor < 0) {
      return json(req, { error: "نشانگر همگام‌سازی تطبیق بانکی نامعتبر است." }, 400);
    }
    const changes = await admin.from("hesab_bank_reconciliation_change_events")
      .select("event_id,session_id,event_type,event_key,payload,device_id,created_at")
      .gt("event_id", cursor)
      .order("event_id", { ascending: true })
      .limit(500);
    if (changes.error) return json(req, { error: "دریافت تغییرات تطبیق بانکی انجام نشد." }, 500);
    const rows = changes.data ?? [];
    const nextCursor = rows.length ? Number(rows[rows.length - 1].event_id) : cursor;
    return json(req, {
      success: true,
      changes: rows,
      cursor: nextCursor,
      has_more: rows.length === 500,
    });
  }

  // Preserve the deployed v9 single-latest encrypted backup contract while
  // the versioned cloud-backup API adds immutable history and manifests.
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
        !Number.isInteger(value.iterations === undefined ? 60_000 : Number(value.iterations)) ||
        Number(value.iterations ?? 60_000) < 60_000 || Number(value.iterations ?? 60_000) > 1_000_000) {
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
        !Number.isInteger((envelope as Record<string, unknown>).iterations === undefined ? 60_000 : Number((envelope as Record<string, unknown>).iterations)) ||
        Number((envelope as Record<string, unknown>).iterations ?? 60_000) < 60_000 ||
        Number((envelope as Record<string, unknown>).iterations ?? 60_000) > 1_000_000) {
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

  if (action === "snapshot") {
    // Read records and event cursor from one MVCC snapshot to avoid skipping a
    // concurrent commit between the records query and cursor query.
    const snapshot = await admin.rpc("hesab_shared_snapshot");
    if (snapshot.error || !snapshot.data) return json(req, { error: "دریافت تصویر همگام‌سازی انجام نشد." }, 500);
    return json(req, { success: true, ...snapshot.data });
  }

  if (action === "pull") {
    const cursor = Math.max(0, Number(body.cursor ?? 0));
    if (!Number.isSafeInteger(cursor)) return json(req, { error: "نشانگر همگام‌سازی نامعتبر است." }, 400);

    const [oldestResult, latestResult] = await Promise.all([
      admin.from("hesab_change_events").select("event_id").order("event_id", { ascending: true }).limit(1),
      admin.from("hesab_change_events").select("event_id").order("event_id", { ascending: false }).limit(1),
    ]);
    if (oldestResult.error || latestResult.error) return json(req, { error: "بررسی تاریخچه همگام‌سازی انجام نشد." }, 500);
    const oldest = Number(oldestResult.data?.[0]?.event_id ?? 0);
    const latestRetained = Number(latestResult.data?.[0]?.event_id ?? 0);

    // A device behind the retention window receives a full snapshot, never a partial history.
    if (oldest > 0 && cursor < oldest - 1) {
      // Reset recovery must use the same atomic record+cursor snapshot as initial bootstrap.
      const snapshot = await admin.rpc("hesab_shared_snapshot");
      if (snapshot.error || !snapshot.data) return json(req, { error: "بازیابی تصویر جدید اطلاعات مشترک انجام نشد." }, 500);
      const snapshotCursor = Number(snapshot.data.latest_event_id ?? 0);
      await admin.from("hesab_sync_cursors").upsert({
        device_id: session.deviceId,
        last_event_id: snapshotCursor,
        updated_at: new Date().toISOString(),
      });
      return json(req, {
        success: true,
        reset_required: true,
        records: snapshot.data.records ?? [],
        changes: [],
        cursor: snapshotCursor,
        has_more: false,
      });
    }

    const changes = await admin.from("hesab_change_events")
      .select("event_id,operation_id,record_key,record_version,device_id,event_type,record_data,created_at")
      .gt("event_id", cursor).order("event_id", { ascending: true }).limit(500);
    if (changes.error) return json(req, { error: "دریافت تغییرات جدید انجام نشد." }, 500);
    const latest = changes.data?.length ? Number(changes.data[changes.data.length - 1].event_id) : Math.max(cursor, latestRetained);
    await admin.from("hesab_sync_cursors").upsert({ device_id: session.deviceId, last_event_id: latest, updated_at: new Date().toISOString() });
    return json(req, { success: true, reset_required: false, changes: changes.data ?? [], cursor: latest, has_more: (changes.data?.length ?? 0) === 500 });
  }

  if (action === "apply") {
    const operationId = String(body.operation_id ?? "");
    const changes = body.changes;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId) ||
        !Array.isArray(changes) || changes.length < 1 || changes.length > 100) {
      return json(req, { error: "بسته تغییرات نامعتبر است." }, 400);
    }
    const result = await admin.rpc("hesab_apply_record_batch", {
      p_device_id: session.deviceId,
      p_operation_id: operationId,
      p_changes: changes,
    });
    if (result.error) {
      const databaseMessage = String(result.error.message ?? "");
      const terminalErrors: Record<string, { message: string; code: string }> = {
        HESAB_LEGACY_RECEIPT_UNVERIFIABLE: {
          message: "رسید قدیمی این عملیات قابل راستی‌آزمایی نیست. بستهٔ محلی حفظ شده و برای بازیابی امن به رسیدگی نیاز دارد.",
          code: "LEGACY_RECEIPT_UNVERIFIABLE",
        },
        HESAB_IDEMPOTENCY_KEY_REUSED: {
          message: "شناسهٔ عملیات قبلاً با محتوای متفاوت استفاده شده است. بستهٔ محلی حفظ شده و همگام‌سازی متوقف شد.",
          code: "IDEMPOTENCY_KEY_REUSED",
        },
        HESAB_OPERATION_DEVICE_MISMATCH: {
          message: "شناسهٔ عملیات به دستگاه دیگری تعلق دارد. بستهٔ محلی حفظ شده و همگام‌سازی متوقف شد.",
          code: "OPERATION_DEVICE_MISMATCH",
        },
      };
      const terminal = terminalErrors[databaseMessage];
      if (terminal) return json(req, { error: terminal.message, code: terminal.code }, 422);
      return json(req, { error: "ثبت تغییرات در پایگاه داده انجام نشد." }, 500);
    }
    if (result.data?.status === "conflict") {
      await admin.from("hesab_sync_conflicts").insert({
        operation_id: operationId,
        device_id: session.deviceId,
        record_key: result.data.record_key,
        expected_version: result.data.expected_version,
        actual_version: result.data.actual_version,
      });
      return json(req, { success: false, conflict: result.data }, 409);
    }
    return json(req, { success: true, result: result.data });
  }

  return json(req, { error: "عملیات پشتیبانی نمی‌شود." }, 400);
});
