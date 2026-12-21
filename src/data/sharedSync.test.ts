import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getSharedDeviceLabel,
  isSharedDeviceId,
  isSharedRecordKey,
  normalizeRemoteDeviceId,
  SHARED_DEVICE_OPTIONS,
  SHARED_RECORD_KEYS,
  uploadEncryptedBackupToSupabase,
  downloadEncryptedBackupFromSupabase,
  logoutSharedDevice,
} from './sharedSync';

test('shared workspace exposes exactly the three approved devices', () => {
  assert.deepEqual(SHARED_DEVICE_OPTIONS.map((device) => device.id), [
    'mehran_mobile',
    'ehsan_mobile',
    'shop_laptop',
  ]);
  assert.equal(isSharedDeviceId('mehran_mobile'), true);
  assert.equal(isSharedDeviceId('ehsan_mobile'), true);
  assert.equal(isSharedDeviceId('shop_laptop'), true);
  assert.equal(isSharedDeviceId('fourth_device'), false);
  assert.equal(getSharedDeviceLabel('mehran_mobile'), 'دستگاه مدیر اول');
  assert.equal(getSharedDeviceLabel('ehsan_mobile'), 'دستگاه مدیر دوم');
  assert.equal(getSharedDeviceLabel('shop_laptop'), 'دستگاه ناظر پشتیبان');
});

test('shared data allowlist includes business records but excludes device-local settings and secrets', () => {
  assert.equal(isSharedRecordKey('journals'), true);
  assert.equal(isSharedRecordKey('invoices'), true);
  assert.equal(isSharedRecordKey('accounts'), true);
  assert.equal(isSharedRecordKey('inventory'), true);
  assert.equal(isSharedRecordKey('purchaseOrders'), true);
  assert.equal(isSharedRecordKey('fifoLayers'), true);
  assert.equal(isSharedRecordKey('subcontractJobs'), true);
  assert.equal(isSharedRecordKey('followupNotes'), true);
  assert.equal(SHARED_RECORD_KEYS.includes('followupNotes'), false);
  assert.equal(isSharedRecordKey('themeMode'), false);
  assert.equal(isSharedRecordKey('role'), false);
  assert.equal(isSharedRecordKey('userPrefs'), false);
  assert.equal(isSharedRecordKey('aiModels'), false);
  assert.equal(isSharedRecordKey('offlineQueue'), false);
  assert.equal(SHARED_RECORD_KEYS.length, 31);
});

test('client record keys exactly match both PostgreSQL allowlists', () => {
  const rpcSql = readFileSync(
    new URL('../../supabase/migrations/20261219170000_hesab_shared_sync_payload_hash.sql', import.meta.url),
    'utf8',
  );
  const tableSql = readFileSync(
    new URL('../../supabase/migrations/20261219173000_hesab_shared_record_key_allowlist.sql', import.meta.url),
    'utf8',
  );
  const rpcBlock = rpcSql.match(/if v_key is null or v_key not in \(([\s\S]*?)\) then/);
  const tableBlock = tableSql.match(/check \(record_key in \(([\s\S]*?)\)\);/);
  assert.ok(rpcBlock, 'RPC SQL record-key allowlist must exist');
  assert.ok(tableBlock, 'table CHECK record-key allowlist must exist');

  const extractKeys = (block: string): string[] =>
    Array.from(block.matchAll(/'([^']+)'/g), (match) => match[1]).sort();
  const clientKeys = [...SHARED_RECORD_KEYS].sort();
  assert.deepEqual(extractKeys(rpcBlock[1]), clientKeys, 'client and RPC allowlists must stay identical');
  assert.deepEqual(extractKeys(tableBlock[1]), clientKeys, 'client and table CHECK allowlists must stay identical');
});

test('unknown remote device metadata is never attributed to an approved device', () => {
  assert.equal(normalizeRemoteDeviceId('mehran_mobile'), 'mehran_mobile');
  assert.equal(normalizeRemoteDeviceId('unregistered_device'), 'unknown');
  assert.equal(normalizeRemoteDeviceId(null), 'unknown');
  assert.equal(normalizeRemoteDeviceId(undefined), 'unknown');
});


test('encrypted cloud backup upload sends only an AES-GCM envelope through the authenticated backup endpoint', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const values = new Map<string, string>([[
    'hesab_shared_session_v1',
    JSON.stringify({
      token: 'test-session-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      deviceId: 'mehran_mobile',
      deviceLabel: 'دستگاه مدیر اول',
    }),
  ]]);
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (url: string, init: RequestInit) => {
      capturedUrl = url;
      capturedInit = init;
      return new Response(JSON.stringify({ stored_at: '2026-12-20T12:00:00.000Z', size_bytes: 456 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  try {
    const envelope = {
      format: 'BILLION_HESAB_ENC_V1',
      alg: 'AES-GCM-PBKDF2',
      salt: '0123456789abcdef',
      iv: '0123456789abcdef',
      ciphertext: 'a'.repeat(48),
      iterations: 310_000,
      createdAt: '2026-12-20T12:00:00.000Z',
    };
    const result = await uploadEncryptedBackupToSupabase(envelope);
    assert.equal(result.sizeBytes, 456);
    assert.equal(result.storedAt, '2026-12-20T12:00:00.000Z');
    assert.match(capturedUrl, /functions\/v1\/hesab-shared-api$/);
    assert.equal(capturedInit?.method, 'POST');
    const headers = capturedInit?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer test-session-token');
    assert.equal(headers['Content-Type'], 'application/json');
    const body = JSON.parse(String(capturedInit?.body));
    assert.equal(body.action, 'backup_upload');
    assert.deepEqual(body.envelope, envelope);
    await assert.rejects(
      () => uploadEncryptedBackupToSupabase({ ...envelope, alg: 'XOR-UTF8-B64' }),
      /فقط فایل پشتیبان AES-GCM رمزگذاری‌شده مجاز است/,
    );
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousFetch) Object.defineProperty(globalThis, 'fetch', previousFetch);
    else Reflect.deleteProperty(globalThis, 'fetch');
  }
});

test('encrypted cloud backup download returns the opaque envelope without client-side transformation', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const values = new Map<string, string>([[
    'hesab_shared_session_v1',
    JSON.stringify({
      token: 'download-session-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      deviceId: 'ehsan_mobile',
      deviceLabel: 'دستگاه مدیر دوم',
    }),
  ]]);
  const envelope = {
    format: 'BILLION_HESAB_ENC_V1',
    alg: 'AES-GCM-PBKDF2',
    salt: 'fedcba9876543210',
    iv: 'abcdef0123456789',
    ciphertext: 'b'.repeat(64),
    iterations: 310_000,
    createdAt: '2026-12-20T12:00:00.000Z',
  };
  let capturedInit: RequestInit | undefined;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (_url: string, init: RequestInit) => {
      capturedInit = init;
      return new Response(JSON.stringify({ success: true, envelope }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  try {
    const result = await downloadEncryptedBackupFromSupabase();
    assert.deepEqual(result, envelope);
    const headers = capturedInit?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer download-session-token');
    assert.equal(JSON.parse(String(capturedInit?.body)).action, 'backup_download');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousFetch) Object.defineProperty(globalThis, 'fetch', previousFetch);
    else Reflect.deleteProperty(globalThis, 'fetch');
  }
});

test('logout preserves the local bearer token when server-side revocation fails', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const values = new Map<string, string>([[
    'hesab_shared_session_v1',
    JSON.stringify({
      token: 'retryable-session-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      deviceId: 'mehran_mobile',
      deviceLabel: 'دستگاه مدیر اول',
    }),
  ]]);
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async () => new Response(JSON.stringify({
      error: 'revocation failed',
      code: 'SESSION_REVOKE_FAILED',
    }), { status: 500, headers: { 'Content-Type': 'application/json' } }),
  });
  try {
    await assert.rejects(() => logoutSharedDevice(), /revocation failed/);
    assert.ok(values.has('hesab_shared_session_v1'), 'retain credentials so revocation can be retried');
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousFetch) Object.defineProperty(globalThis, 'fetch', previousFetch);
    else Reflect.deleteProperty(globalThis, 'fetch');
  }
});

test('logout clears the local bearer token only after server confirms revocation', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const values = new Map<string, string>([[
    'hesab_shared_session_v1',
    JSON.stringify({
      token: 'revoked-session-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      deviceId: 'ehsan_mobile',
      deviceLabel: 'دستگاه مدیر دوم',
    }),
  ]]);
  let capturedAuthorization = '';
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    } },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (_url: string, init: RequestInit) => {
      capturedAuthorization = ((init.headers as Record<string, string>).Authorization);
      return new Response(JSON.stringify({ success: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  try {
    await logoutSharedDevice();
    assert.equal(capturedAuthorization, 'Bearer revoked-session-token');
    assert.equal(values.has('hesab_shared_session_v1'), false);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousFetch) Object.defineProperty(globalThis, 'fetch', previousFetch);
    else Reflect.deleteProperty(globalThis, 'fetch');
  }
});

test('edge authentication checks session-revocation failures before issuing or confirming sessions', () => {
  const edge = readFileSync(
    new URL('../../supabase/functions/hesab-shared-api/index.ts', import.meta.url),
    'utf8',
  );
  assert.match(edge, /const revokedSessions = await admin\.from\("hesab_device_sessions"\)[\s\S]*?if \(revokedSessions\.error\)/);
  assert.match(edge, /const revoked = await admin\.from\("hesab_device_sessions"\)[\s\S]*?if \(revoked\.error\)[\s\S]*?SESSION_REVOKE_FAILED/);
});
