#!/usr/bin/env node
const API_URL = process.env.HESAB_SHARED_API_URL?.trim()
  || "https://uqoswufsvvpgmlsktwpp.supabase.co/functions/v1/hesab-shared-api";
const API_KEY = process.env.HESAB_SHARED_PUBLISHABLE_KEY?.trim()
  || "sb_publishable_TVI9tGdi_jZR-wxY31ARDQ_vdsYY_PP";
const PASSWORD = process.env.HESAB_PHASE4_WORKSPACE_PASSWORD ?? "";
const DEVICE_ID = process.env.HESAB_PHASE4_DEVICE_ID?.trim() || "mehran_mobile";

if (process.env.HESAB_PHASE4_CONFIRM_SESSION_REPLACEMENT !== "yes") {
  throw new Error("Explicit approval is required because this test replaces and expires the selected device session.");
}
if (!PASSWORD || PASSWORD.length < 8 || PASSWORD.length > 128) {
  throw new Error("HESAB_PHASE4_WORKSPACE_PASSWORD is required.");
}
if (!["mehran_mobile", "shop_laptop"].includes(DEVICE_ID)) {
  throw new Error("Choose one of the two approved test devices.");
}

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

const startedAt = new Date().toISOString();
console.log(`Starting controlled database-expiry acceptance for ${DEVICE_ID}; started_at=${startedAt}`);
const login = await request("login", { device_id: DEVICE_ID, password: PASSWORD });
if (!login.session_token) throw new Error("Login did not return a session token.");
const token = login.session_token;
await request("snapshot", {}, token);
console.log(`SESSION_EXPIRY_TEST_READY device_id=${DEVICE_ID} started_at=${startedAt}`);
console.log("The test session is now waiting for the controlled expires_at update; no business records are modified.");
await new Promise((resolve) => setTimeout(resolve, 90_000));

const response = await fetch(API_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    apikey: API_KEY,
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({ action: "snapshot" }),
  cache: "no-store",
});
const result = await response.json().catch(() => ({}));
if (response.status !== 401 || result.code !== "SESSION_INVALID") {
  throw new Error(`Expired database session was not rejected as expected: HTTP ${response.status}, code=${result.code ?? "none"}`);
}
console.log("PASS: an otherwise unexpired signed token was rejected after its database session expires.");
console.log("PHASE 4 LIVE SESSION EXPIRY ACCEPTANCE: PASS");
