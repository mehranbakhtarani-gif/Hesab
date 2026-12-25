#!/usr/bin/env node
import { randomUUID } from "node:crypto";

const API_URL = process.env.HESAB_SHARED_API_URL?.trim()
  || "https://uqoswufsvvpgmlsktwpp.supabase.co/functions/v1/hesab-shared-api";
const API_KEY = process.env.HESAB_SHARED_PUBLISHABLE_KEY?.trim()
  || "sb_publishable_TVI9tGdi_jZR-wxY31ARDQ_vdsYY_PP";
const PASSWORD = process.env.HESAB_PHASE4_WORKSPACE_PASSWORD ?? "";
const DEVICE_A = process.env.HESAB_PHASE4_DEVICE_A?.trim() || "mehran_mobile";
const DEVICE_B = process.env.HESAB_PHASE4_DEVICE_B?.trim() || "shop_laptop";
const ALLOWED_DEVICES = new Set(["mehran_mobile", "ehsan_mobile", "shop_laptop"]);
const MARKER_PREFIX = "HESAB-PHASE4-LIVE-SYNC-";

if (process.env.HESAB_PHASE4_CONFIRM_SESSION_REPLACEMENT !== "yes") {
  throw new Error("This probe replaces active sessions for both selected device slots. Set HESAB_PHASE4_CONFIRM_SESSION_REPLACEMENT=yes only after coordinating re-login on those devices.");
}
if (!PASSWORD || PASSWORD.length < 8) {
  throw new Error("Set HESAB_PHASE4_WORKSPACE_PASSWORD in the local environment or GitHub Actions secret.");
}
if (!ALLOWED_DEVICES.has(DEVICE_A) || !ALLOWED_DEVICES.has(DEVICE_B) || DEVICE_A === DEVICE_B) {
  throw new Error("Choose two distinct enrolled device IDs: mehran_mobile, ehsan_mobile, shop_laptop.");
}

const sessions = [];
let originalAuditLogs;
let markerId;
let appliedVersion;
let restored = false;

async function request(action, payload = {}, token) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: API_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ action, ...payload }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`${action} failed with HTTP ${response.status}: ${result.code ?? result.error ?? "unknown error"}`);
    error.status = response.status;
    error.code = result.code;
    throw error;
  }
  return result;
}

async function login(deviceId) {
  const result = await request("login", { device_id: deviceId, password: PASSWORD });
  if (!result.session_token) throw new Error(`Login returned no session for ${deviceId}.`);
  const session = { deviceId, token: result.session_token };
  sessions.push(session);
  return session;
}

async function snapshot(session) {
  const result = await request("snapshot", {}, session.token);
  if (!Array.isArray(result.records) || !Number.isSafeInteger(Number(result.latest_event_id))) {
    throw new Error("Snapshot response did not contain records and an atomic event cursor.");
  }
  return { records: result.records, cursor: Number(result.latest_event_id) };
}

function getAuditLogs(snapshotResult) {
  const record = snapshotResult.records.find((item) => item.record_key === "auditLogs");
  if (!record || record.deleted_at || !Array.isArray(record.record_data)) {
    throw new Error("The shared auditLogs record is missing, deleted, or not an array; refusing to mutate it.");
  }
  return { data: record.record_data, version: Number(record.version) };
}

async function apply(session, operationId, expectedVersion, data) {
  const result = await request("apply", {
    operation_id: operationId,
    changes: [{ record_key: "auditLogs", expected_version: expectedVersion, data }],
  }, session.token);
  if (!result.success || !result.result || !["applied", "duplicate"].includes(result.result.status)) {
    throw new Error("Apply did not return an accepted idempotent result.");
  }
  const record = result.result.records?.find((item) => item.record_key === "auditLogs");
  if (!record || !Number.isSafeInteger(Number(record.version))) {
    throw new Error("Apply response did not include the resulting auditLogs version.");
  }
  return { status: result.result.status, version: Number(record.version), operationId: result.result.operation_id };
}

async function pullUntil(session, cursor, predicate) {
  let next = cursor;
  for (let pageNumber = 0; pageNumber < 10; pageNumber += 1) {
    const page = await request("pull", { cursor: next }, session.token);
    if (!Array.isArray(page.changes) || !Number.isSafeInteger(Number(page.cursor))) {
      throw new Error("Pull response did not contain a valid change page and cursor.");
    }
    const match = page.changes.find(predicate);
    if (match) return { match, cursor: Number(page.cursor) };
    next = Number(page.cursor);
    if (!page.has_more) break;
  }
  throw new Error("The second device did not receive the expected auditLogs change within ten pull pages.");
}

async function restoreIfSafe(session) {
  if (!originalAuditLogs || !markerId || restored) return;
  const current = getAuditLogs(await snapshot(session));
  const stillContainsMarker = current.data.some((item) => item?.id === markerId);
  if (!stillContainsMarker) {
    restored = true;
    return;
  }
  if (appliedVersion === undefined || current.version !== appliedVersion) {
    throw new Error("Cleanup stopped safely: auditLogs changed after the test write; refusing to overwrite concurrent data.");
  }
  await apply(session, randomUUID(), current.version, originalAuditLogs);
  const after = getAuditLogs(await snapshot(session));
  if (after.data.some((item) => item?.id === markerId) || JSON.stringify(after.data) !== JSON.stringify(originalAuditLogs)) {
    throw new Error("Cleanup verification failed: auditLogs does not exactly match its pre-test payload.");
  }
  restored = true;
}

try {
  console.log(`Starting authenticated live-sync round-trip: ${DEVICE_A} -> ${DEVICE_B}`);
  const deviceA = await login(DEVICE_A);
  const deviceB = await login(DEVICE_B);
  const [beforeA, beforeB] = await Promise.all([snapshot(deviceA), snapshot(deviceB)]);
  const before = getAuditLogs(beforeA);
  const peerBefore = getAuditLogs(beforeB);
  if (before.version !== peerBefore.version || JSON.stringify(before.data) !== JSON.stringify(peerBefore.data)) {
    throw new Error("The two devices did not start from the same auditLogs version; refusing to mutate a divergent record.");
  }
  originalAuditLogs = before.data;
  markerId = MARKER_PREFIX + randomUUID();
  const marker = {
    id: markerId,
    type: "system",
    action: "phase4_live_sync_acceptance",
    entityKey: markerId,
    createdAt: new Date().toISOString(),
    metadata: { purpose: "non_financial_cross_device_sync_probe" },
  };
  const operationId = randomUUID();
  const nextData = [...originalAuditLogs, marker];
  const firstApply = await apply(deviceA, operationId, before.version, nextData);
  appliedVersion = firstApply.version;
  const retry = await apply(deviceA, operationId, before.version, nextData);
  if (retry.version !== firstApply.version || retry.operationId !== firstApply.operationId) {
    throw new Error("Idempotent retry did not return the original operation result.");
  }
  console.log("PASS: authenticated apply and same-operation retry preserved the original result.");

  const received = await pullUntil(
    deviceB,
    beforeB.cursor,
    (change) => change.record_key === "auditLogs" &&
      Array.isArray(change.record_data) &&
      change.record_data.some((item) => item?.id === markerId),
  );
  if (Number(received.match.record_version) !== firstApply.version) {
    throw new Error("Second device received the marker at an unexpected record version.");
  }
  console.log("PASS: second authenticated device pulled and observed the synthetic marker.");

  const restore = await apply(deviceA, randomUUID(), appliedVersion, originalAuditLogs);
  const restoredPage = await pullUntil(
    deviceB,
    received.cursor,
    (change) => change.record_key === "auditLogs" &&
      Array.isArray(change.record_data) &&
      !change.record_data.some((item) => item?.id === markerId) &&
      JSON.stringify(change.record_data) === JSON.stringify(originalAuditLogs),
  );
  if (Number(restoredPage.match.record_version) !== restore.version) {
    throw new Error("Second device did not receive the exact restored auditLogs version.");
  }
  const finalA = getAuditLogs(await snapshot(deviceA));
  const finalB = getAuditLogs(await snapshot(deviceB));
  if (JSON.stringify(finalA.data) !== JSON.stringify(originalAuditLogs) ||
      JSON.stringify(finalB.data) !== JSON.stringify(originalAuditLogs)) {
    throw new Error("Final snapshots do not match the exact pre-test auditLogs payload.");
  }
  restored = true;
  console.log("PASS: exact pre-test payload was restored and both device snapshots converged.");
  console.log("PHASE 4 LIVE SYNC ACCEPTANCE: PASS");
} catch (error) {
  console.error(`PHASE 4 LIVE SYNC ACCEPTANCE: FAIL — ${error.message}`);
  const sessionA = sessions.find((session) => session.deviceId === DEVICE_A);
  if (sessionA && originalAuditLogs && markerId && !restored) {
    try {
      await restoreIfSafe(sessionA);
      console.log("Cleanup verified: the synthetic marker is absent and the original auditLogs payload is restored.");
    } catch (cleanupError) {
      console.error(`CLEANUP REQUIRES REVIEW — ${cleanupError.message}`);
    }
  }
  process.exitCode = 1;
} finally {
  for (const session of sessions) {
    try {
      await request("logout", {}, session.token);
    } catch (error) {
      console.error(`Session revocation warning for ${session.deviceId}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
