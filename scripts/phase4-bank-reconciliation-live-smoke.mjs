#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID, webcrypto } from "node:crypto";

const API_URL = process.env.HESAB_SHARED_API_URL?.trim()
  || "https://uqoswufsvvpgmlsktwpp.supabase.co/functions/v1/hesab-shared-api";
const API_KEY = process.env.HESAB_SHARED_PUBLISHABLE_KEY?.trim()
  || "sb_publishable_TVI9tGdi_jZR-wxY31ARDQ_vdsYY_PP";
const PASSWORD = process.env.HESAB_PHASE4_WORKSPACE_PASSWORD ?? "";
const DEVICE_A = process.env.HESAB_PHASE4_DEVICE_A?.trim() || "mehran_mobile";
const DEVICE_B = process.env.HESAB_PHASE4_DEVICE_B?.trim() || "shop_laptop";
const ALLOWED_DEVICES = new Set(["mehran_mobile", "ehsan_mobile", "shop_laptop"]);

if (process.env.HESAB_PHASE4_CONFIRM_SESSION_REPLACEMENT !== "yes") {
  throw new Error("This controlled acceptance replaces the active sessions for both selected device slots. Confirm device re-login before running.");
}
if (!PASSWORD || PASSWORD.length < 8 || PASSWORD.length > 128) {
  throw new Error("Set HESAB_PHASE4_WORKSPACE_PASSWORD in GitHub Actions secrets.");
}
if (!ALLOWED_DEVICES.has(DEVICE_A) || !ALLOWED_DEVICES.has(DEVICE_B) || DEVICE_A === DEVICE_B) {
  throw new Error("Choose two distinct enrolled device IDs.");
}
if (!webcrypto?.subtle) throw new Error("Node Web Crypto is required for encrypted backup acceptance.");

const sessions = [];
let sessionId;
let backupId;
let backupUploaded = false;
let backupDeleted = false;
let bankSessionCleaned = false;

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

async function expectFailure(action, payload, token, status, code) {
  let failure;
  try {
    await request(action, payload, token);
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, `${action} unexpectedly succeeded`);
  assert.equal(failure.status, status, `${action} returned an unexpected HTTP status`);
  if (code) assert.equal(failure.code, code, `${action} returned an unexpected error code`);
  return failure;
}

async function login(deviceId) {
  const result = await request("login", { device_id: deviceId, password: PASSWORD });
  assert.ok(result.session_token, `Login returned no token for ${deviceId}`);
  const session = { deviceId, token: result.session_token, loggedOut: false };
  sessions.push(session);
  return session;
}

async function logout(session) {
  if (!session || session.loggedOut) return;
  await request("logout", {}, session.token);
  session.loggedOut = true;
}

async function pullChanges(session, initialCursor = 0) {
  let cursor = initialCursor;
  const changes = [];
  for (let pageNumber = 0; pageNumber < 50; pageNumber += 1) {
    const page = await request("bank_reconciliation_pull", { cursor }, session.token);
    assert.ok(Array.isArray(page.changes), "Bank pull did not return a change array.");
    assert.ok(Number.isSafeInteger(Number(page.cursor)), "Bank pull returned an invalid cursor.");
    changes.push(...page.changes);
    const next = Number(page.cursor);
    if (!page.has_more) return { changes, cursor: next };
    assert.ok(next > cursor, "Bank pull cursor did not advance while more events remained.");
    cursor = next;
  }
  throw new Error("Bank pull exceeded the 50-page acceptance safety limit.");
}

async function sendAndDiscardResponse(action, payload, token) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: API_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action, ...payload }),
    cache: "no-store",
  });
  // Deliberately discard the response body to emulate a client that cannot
  // consume the result after the server has committed the operation.
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`First apply failed before commit confirmation: HTTP ${response.status} ${body.code ?? body.error ?? ""}`);
  }
}

async function deriveBackupKey(passphrase, salt) {
  const material = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return webcrypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 60_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function createEncryptedEnvelope(payload, passphrase) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveBackupKey(passphrase, salt);
  const serialized = JSON.stringify(payload);
  const ciphertext = await webcrypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(serialized),
  );
  const envelope = {
    format: "BILLION_HESAB_ENC_V1",
    alg: "AES-GCM-PBKDF2",
    iterations: 60_000,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    ciphertext: Buffer.from(ciphertext).toString("base64"),
    createdAt: new Date().toISOString(),
  };
  return {
    envelope,
    serialized: JSON.stringify(envelope),
    sha256: createHash("sha256").update(JSON.stringify(envelope)).digest("hex"),
    expectedPlaintext: serialized,
  };
}

async function decryptEnvelope(envelope, passphrase) {
  const key = await deriveBackupKey(passphrase, Buffer.from(envelope.salt, "base64"));
  const plaintext = await webcrypto.subtle.decrypt(
    { name: "AES-GCM", iv: Buffer.from(envelope.iv, "base64") },
    key,
    Buffer.from(envelope.ciphertext, "base64"),
  );
  return Buffer.from(plaintext).toString("utf8");
}

function mutateBase64(value) {
  const replacement = value[0] === "A" ? "B" : "A";
  return replacement + value.slice(1);
}

try {
  console.log(`Starting synthetic bank cloud acceptance: ${DEVICE_A} -> ${DEVICE_B}`);
  const deviceA = await login(DEVICE_A);
  const deviceB = await login(DEVICE_B);
  const [beforeA, beforeB] = await Promise.all([
    pullChanges(deviceA, 0),
    pullChanges(deviceB, 0),
  ]);

  sessionId = `phase4-live-acceptance-${randomUUID()}`;
  const rowId = `synthetic-bank-row-${randomUUID()}`;
  const voucherId = `synthetic-voucher-${randomUUID()}`;
  const baseline = {
    sessionId,
    createdAt: new Date().toISOString(),
    bankAccountCode: "TEST-ONLY-NON-FINANCIAL",
    rows: [{
      statementLine: {
        id: rowId,
        rowIndex: 1,
        date: "2026-12-25",
        description: "Synthetic non-financial Phase 4 acceptance row",
        depositIrr: 0,
        withdrawalIrr: 0,
      },
      confidence: "exact_date_amount",
      suggestedMatch: {
        lineKey: "phase4-synthetic-line",
        voucherId,
        voucherNumber: "TEST-ONLY",
        date: "2026-12-25",
        description: "Synthetic acceptance fixture",
        amountIrr: 0,
        dateDiffDays: 0,
        score: 100,
        reason: "Synthetic test fixture only",
      },
      alternativeCandidates: [],
      isDuplicateInStatement: false,
      duplicateOfRowIds: [],
      reviewStatus: "pending_review",
    }],
    unmatchedBookLines: [],
    summary: {
      bankAccountCode: "TEST-ONLY-NON-FINANCIAL",
      statementLineCount: 1,
      bookLineCount: 1,
      matchedAutoCount: 1,
      ambiguousCount: 0,
      unmatchedBankCount: 0,
      unmatchedBookCount: 0,
      duplicateStatementCount: 0,
      confirmedCount: 0,
      pendingReviewCount: 1,
      bookEndingBalanceIrr: 0,
      statementNetMovementIrr: 0,
      statementEndingBalanceIrr: 0,
      bankVsBookDifferenceIrr: 0,
      unmatchedBankNetIrr: 0,
      unmatchedBookNetIrr: 0,
      isFullyReviewed: false,
    },
  };
  const eventA = {
    version: 1,
    eventId: randomUUID(),
    sessionId,
    statementRowId: rowId,
    reviewStatus: "confirmed",
    linkedVoucherId: voucherId,
    reviewedBy: "CI synthetic reviewer A",
    reviewedAt: new Date().toISOString(),
    resolvesEventIds: [],
  };
  const initialSession = {
    session_id: sessionId,
    schema_version: 1,
    baseline,
    review_events: [eventA],
  };
  const operationA = randomUUID();

  await sendAndDiscardResponse("bank_reconciliation_apply", {
    operation_id: operationA,
    sessions: [initialSession],
  }, deviceA.token);
  const retry = await request("bank_reconciliation_apply", {
    operation_id: operationA,
    sessions: [initialSession],
  }, deviceA.token);
  assert.equal(retry.result?.idempotent_replay, true);
  assert.equal(retry.result?.new_sessions, 1);
  assert.equal(retry.result?.new_review_events, 1);
  console.log("PASS: committed apply retried with the same operation ID after discarding the first response.");

  const firstPull = await pullChanges(deviceB, beforeB.cursor);
  const baselineChange = firstPull.changes.find((change) =>
    change.session_id === sessionId && change.event_type === "baseline");
  const eventChange = firstPull.changes.find((change) =>
    change.session_id === sessionId && change.event_type === "review_event" &&
    change.payload?.eventId === eventA.eventId);
  assert.ok(baselineChange, "Second device did not pull the immutable bank baseline.");
  assert.deepEqual(baselineChange.payload, baseline);
  assert.ok(eventChange, "Second device did not pull the immutable review event.");
  console.log("PASS: second authenticated device pulled the baseline and review event by cursor.");

  const duplicate = await request("bank_reconciliation_apply", {
    operation_id: randomUUID(),
    sessions: [initialSession],
  }, deviceB.token);
  assert.equal(duplicate.result?.new_sessions, 0);
  assert.equal(duplicate.result?.new_review_events, 0);
  console.log("PASS: same event ID and payload were deduplicated across devices.");

  const changedEvent = { ...eventA, reviewNote: "altered payload must be rejected" };
  await expectFailure("bank_reconciliation_apply", {
    operation_id: randomUUID(),
    sessions: [{ ...initialSession, review_events: [changedEvent] }],
  }, deviceB.token, 409, "BANK_EVENT_ID_REUSED");
  const changedBaseline = { ...baseline, bankAccountCode: "DIFFERENT-TEST-ACCOUNT" };
  await expectFailure("bank_reconciliation_apply", {
    operation_id: randomUUID(),
    sessions: [{ ...initialSession, baseline: changedBaseline }],
  }, deviceB.token, 409, "BANK_BASELINE_MISMATCH");
  console.log("PASS: changed event payload and changed immutable baseline were rejected with HTTP 409.");

  const eventB = {
    version: 1,
    eventId: randomUUID(),
    sessionId,
    statementRowId: rowId,
    reviewStatus: "rejected",
    reviewedBy: "CI synthetic reviewer B",
    reviewedAt: new Date(Date.now() + 1_000).toISOString(),
    resolvesEventIds: [],
  };
  const conflictApply = await request("bank_reconciliation_apply", {
    operation_id: randomUUID(),
    sessions: [{ ...initialSession, review_events: [eventA, eventB] }],
  }, deviceB.token);
  assert.equal(conflictApply.result?.new_review_events, 1);

  const resolution = {
    version: 1,
    eventId: randomUUID(),
    sessionId,
    statementRowId: rowId,
    reviewStatus: "confirmed",
    linkedVoucherId: voucherId,
    reviewedBy: "CI synthetic reviewer resolution",
    reviewedAt: new Date(Date.now() + 2_000).toISOString(),
    resolvesEventIds: [eventA.eventId, eventB.eventId],
  };
  const resolutionApply = await request("bank_reconciliation_apply", {
    operation_id: randomUUID(),
    sessions: [{ ...initialSession, review_events: [eventA, eventB, resolution] }],
  }, deviceA.token);
  assert.equal(resolutionApply.result?.new_review_events, 1);

  const secondDevicePull = await pullChanges(deviceA, beforeA.cursor);
  const receivedIds = new Set(secondDevicePull.changes
    .filter((change) => change.session_id === sessionId && change.event_type === "review_event")
    .map((change) => change.payload?.eventId));
  assert.ok(receivedIds.has(eventA.eventId));
  assert.ok(receivedIds.has(eventB.eventId));
  assert.ok(receivedIds.has(resolution.eventId));
  console.log("PASS: concurrent review decisions remained append-only and the later explicit resolution was retained.");

  await logout(deviceA);
  await expectFailure("bank_reconciliation_pull", { cursor: 0 }, deviceA.token, 401, "SESSION_INVALID");
  console.log("PASS: a revoked device session was rejected by the bank cloud endpoint.");

  const finalReport = {
    ...baseline,
    rows: [{
      ...baseline.rows[0],
      reviewStatus: "confirmed",
      linkedVoucherId: voucherId,
      reviewedBy: resolution.reviewedBy,
      reviewedAt: resolution.reviewedAt,
    }],
    summary: {
      ...baseline.summary,
      confirmedCount: 1,
      pendingReviewCount: 0,
      isFullyReviewed: true,
    },
  };
  const backupPayload = {
    version: 5,
    exportedAt: new Date().toISOString(),
    bankReconciliation: {
      version: 1,
      lastSessionId: sessionId,
      sessions: [{
        version: 1,
        sourceFileName: "synthetic-local-only-statement.csv",
        savedAt: new Date().toISOString(),
        report: finalReport,
        reviewEvents: [eventA, eventB, resolution],
        externalConflictRowIds: [],
      }],
    },
  };
  const encrypted = await createEncryptedEnvelope(backupPayload, PASSWORD);
  backupId = randomUUID();
  const upload = await request("cloud_backup_upload", {
    backup_id: backupId,
    envelope: encrypted.envelope,
    sha256: encrypted.sha256,
  }, deviceB.token);
  backupUploaded = true;
  assert.equal(upload.backup?.backup_id, backupId);
  assert.equal(upload.backup?.sha256, encrypted.sha256);

  const listed = await request("cloud_backup_list", {}, deviceB.token);
  assert.ok(listed.backups?.some((backup) => backup.backup_id === backupId));
  const downloaded = await request("cloud_backup_download", { backup_id: backupId }, deviceB.token);
  assert.equal(downloaded.backup_id, backupId);
  assert.deepEqual(downloaded.envelope, encrypted.envelope);
  const plaintext = await decryptEnvelope(downloaded.envelope, PASSWORD);
  assert.equal(plaintext, encrypted.expectedPlaintext);
  await assert.rejects(() => decryptEnvelope(downloaded.envelope, PASSWORD + "-wrong-passphrase"));
  await expectFailure("cloud_backup_upload", {
    backup_id: randomUUID(),
    envelope: { ...encrypted.envelope, ciphertext: mutateBase64(encrypted.envelope.ciphertext) },
    sha256: encrypted.sha256,
  }, deviceB.token, 400);
  console.log("PASS: encrypted cloud backup upload/list/download/read-back, correct restore decryption, wrong-passphrase and tamper rejection.");

  await request("cloud_backup_delete", { backup_id: backupId }, deviceB.token);
  backupDeleted = true;
  const afterDelete = await request("cloud_backup_list", {}, deviceB.token);
  assert.ok(!afterDelete.backups?.some((backup) => backup.backup_id === backupId));

  const cleanup = await request("bank_reconciliation_test_cleanup", { session_id: sessionId }, deviceB.token);
  assert.equal(cleanup.cleaned, true);
  bankSessionCleaned = true;
  const afterCleanup = await pullChanges(deviceB, 0);
  assert.ok(!afterCleanup.changes.some((change) => change.session_id === sessionId));
  console.log("PASS: synthetic bank session and encrypted cloud backup were removed after acceptance.");
  console.log("PHASE 4 BANK + ENCRYPTED BACKUP LIVE ACCEPTANCE: PASS");
} catch (error) {
  console.error(`PHASE 4 BANK + ENCRYPTED BACKUP LIVE ACCEPTANCE: FAIL — ${error.message}`);
  process.exitCode = 1;
} finally {
  const cleanupSession = sessions.find((session) => !session.loggedOut);
  if (sessionId && !bankSessionCleaned && cleanupSession) {
    try {
      const cleanup = await request("bank_reconciliation_test_cleanup", { session_id: sessionId }, cleanupSession.token);
      bankSessionCleaned = cleanup.cleaned === true;
      if (!bankSessionCleaned) throw new Error("Synthetic session cleanup returned false.");
      console.log("Cleanup verified: synthetic bank session removed.");
    } catch (error) {
      console.error(`CLEANUP REQUIRES REVIEW — synthetic bank session: ${error.message}`);
      process.exitCode = 1;
    }
  }
  if (backupId && backupUploaded && !backupDeleted) {
    const backupSession = sessions.find((session) => !session.loggedOut);
    if (backupSession) {
      try {
        await request("cloud_backup_delete", { backup_id: backupId }, backupSession.token);
        backupDeleted = true;
      } catch (error) {
        console.error(`CLEANUP REQUIRES REVIEW — encrypted backup ${backupId}: ${error.message}`);
        process.exitCode = 1;
      }
    }
  }
  for (const session of sessions) {
    try {
      await logout(session);
    } catch (error) {
      console.error(`Session revocation warning for ${session.deviceId}: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
