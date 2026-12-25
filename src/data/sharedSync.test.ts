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
} from './sharedSync';
import { SHARED_STORAGE_KEY_MAP } from './storage';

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
  assert.equal(getSharedDeviceLabel('mehran_mobile'), 'موبایل مهران');
  assert.equal(getSharedDeviceLabel('ehsan_mobile'), 'موبایل احسان');
  assert.equal(getSharedDeviceLabel('shop_laptop'), 'لپ‌تاپ مغازه');
});

test('shared data allowlist includes business records but excludes device-local settings and secrets', () => {
  assert.equal(isSharedRecordKey('journals'), true);
  assert.equal(isSharedRecordKey('invoices'), true);
  assert.equal(isSharedRecordKey('accounts'), true);
  assert.equal(isSharedRecordKey('inventory'), true);
  assert.equal(isSharedRecordKey('purchaseOrders'), true);
  assert.equal(isSharedRecordKey('fifoLayers'), true);
  assert.equal(isSharedRecordKey('subcontractJobs'), true);
  assert.equal(isSharedRecordKey('pinnedInvoices'), false);
  assert.equal(isSharedRecordKey('themeMode'), false);
  assert.equal(isSharedRecordKey('role'), false);
  assert.equal(isSharedRecordKey('userPrefs'), false);
  assert.equal(isSharedRecordKey('aiModels'), false);
  assert.equal(isSharedRecordKey('offlineQueue'), false);
  assert.equal(SHARED_RECORD_KEYS.length, 30);
  assert.deepEqual([...new Set(Object.values(SHARED_STORAGE_KEY_MAP))].sort(), [...SHARED_RECORD_KEYS].sort());
});

test('client record keys exactly match both PostgreSQL allowlists', () => {
  const rpcSql = readFileSync(
    new URL('../../supabase/migrations/20261225023000_hesab_exclude_device_local_pinned_invoices.sql', import.meta.url),
    'utf8',
  );
  const tableSql = readFileSync(
    new URL('../../supabase/migrations/20261225023000_hesab_exclude_device_local_pinned_invoices.sql', import.meta.url),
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
test('initial and reset snapshots both use the atomic records-plus-cursor RPC', () => {
  const edgeSource = readFileSync(
    new URL('../../supabase/functions/hesab-shared-api/index.ts', import.meta.url),
    'utf8',
  );
  const atomicSnapshotCalls = [...edgeSource.matchAll(/admin\.rpc\("hesab_shared_snapshot"\)/g)];
  assert.equal(atomicSnapshotCalls.length, 2, 'bootstrap and retention reset must both use the atomic snapshot RPC');
  assert.equal(edgeSource.includes('admin.from("hesab_records")'), false, 'no non-atomic record-only snapshot query may remain');
});

const testSession = {
  token: 'unit-test-session-token',
  expiresAt: '2099-12-31T23:59:59.000Z',
  deviceId: 'mehran_mobile' as const,
  deviceLabel: 'موبایل مهران',
};

async function withMockedSharedFetch(
  handler: (url: string, init: RequestInit) => Promise<Response>,
  run: () => Promise<void>,
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {})) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('authenticated snapshot sends the bearer session and maps the atomic cursor response', async () => {
  const { fetchSharedSnapshot } = await import('./sharedSync');
  await withMockedSharedFetch(async (url, init) => {
    assert.match(url, /\/functions\/v1\/hesab-shared-api$/);
    assert.equal(init.method, 'POST');
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    assert.deepEqual(JSON.parse(String(init.body)), { action: 'snapshot' });
    return new Response(JSON.stringify({
      records: [{ record_key: 'journals', record_data: [], version: 4, updated_by_device: 'ehsan_mobile', updated_at: '2026-12-25T00:00:00.000Z', deleted_at: null }],
      latest_event_id: 91,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const snapshot = await fetchSharedSnapshot(testSession);
    assert.equal(snapshot.latestEventId, 91);
    assert.equal(snapshot.records[0]?.record_key, 'journals');
    assert.equal(snapshot.records[0]?.version, 4);
  });
});

test('pull sends the persisted cursor and preserves retention-reset snapshot metadata', async () => {
  const { pullSharedChanges } = await import('./sharedSync');
  await withMockedSharedFetch(async (_url, init) => {
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    assert.deepEqual(JSON.parse(String(init.body)), { action: 'pull', cursor: 12 });
    return new Response(JSON.stringify({
      changes: [],
      cursor: 30,
      has_more: false,
      reset_required: true,
      records: [{ record_key: 'invoices', record_data: [], version: 8, updated_by_device: 'mehran_mobile', updated_at: '2026-12-25T00:00:00.000Z', deleted_at: null }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const pulled = await pullSharedChanges(12, testSession);
    assert.deepEqual(pulled, {
      changes: [],
      cursor: 30,
      hasMore: false,
      resetRequired: true,
      records: [{ record_key: 'invoices', record_data: [], version: 8, updated_by_device: 'mehran_mobile', updated_at: '2026-12-25T00:00:00.000Z', deleted_at: null }],
    });
  });
});

test('apply uses a stable caller-supplied operation id and rejects invalid record keys before transport', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  let requests = 0;
  await withMockedSharedFetch(async (_url, init) => {
    requests += 1;
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    assert.deepEqual(JSON.parse(String(init.body)), {
      action: 'apply',
      operation_id: 'a1000000-0000-4000-8000-000000000001',
      changes: [{ record_key: 'journals', expected_version: 3, data: [] }],
    });
    return new Response(JSON.stringify({
      result: { status: 'applied', operation_id: 'a1000000-0000-4000-8000-000000000001', records: [{ record_key: 'journals', version: 4 }] },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await applySharedChanges(
      [{ record_key: 'journals', expected_version: 3, data: [] }],
      testSession,
      'a1000000-0000-4000-8000-000000000001',
    );
    assert.equal(result.status, 'applied');
    assert.equal(result.records?.[0]?.version, 4);
    await assert.rejects(
      applySharedChanges([{ record_key: 'pinnedInvoices' as any, expected_version: 0, data: [] }], testSession, 'invalid-key-operation'),
      /بسته تغییرات معتبر نیست/,
    );
    assert.equal(requests, 1, 'invalid shared keys must be rejected before making a network request');
  });
});

test('shared API errors preserve HTTP status, server code and conflict details', async () => {
  const { fetchSharedSnapshot } = await import('./sharedSync');
  await withMockedSharedFetch(async () => new Response(JSON.stringify({
    error: 'نسخه رکورد تغییر کرده است.',
    code: 'VERSION_CONFLICT',
    conflict: { record_key: 'journals', current_version: 5 },
  }), { status: 409, headers: { 'content-type': 'application/json' } }), async () => {
    await assert.rejects(fetchSharedSnapshot(testSession), (error: unknown) => {
      const failure = error as Error & { status?: number; code?: string; details?: unknown };
      assert.equal(failure.status, 409);
      assert.equal(failure.code, 'VERSION_CONFLICT');
      assert.deepEqual(failure.details, { record_key: 'journals', current_version: 5 });
      return true;
    });
  });
});



test('a transport retry reuses the same immutable apply operation id and payload', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  const observed: Array<{ operation_id: string; changes: unknown }> = [];
  let attempts = 0;
  await withMockedSharedFetch(async (_url, init) => {
    attempts += 1;
    const body = JSON.parse(String(init.body)) as { operation_id: string; changes: unknown };
    observed.push({ operation_id: body.operation_id, changes: body.changes });
    if (attempts === 1) throw new TypeError('simulated network interruption');
    return new Response(JSON.stringify({
      result: { status: 'applied', operation_id: body.operation_id, records: [{ record_key: 'journals', version: 5 }] },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const changes = [{ record_key: 'journals' as const, expected_version: 4, data: [{ id: 'journal-1' }] }];
    const operationId = 'a2000000-0000-4000-8000-000000000002';
    await assert.rejects(applySharedChanges(changes, testSession, operationId), /simulated network interruption/);
    const retried = await applySharedChanges(changes, testSession, operationId);
    assert.equal(retried.status, 'applied');
    assert.equal(attempts, 2);
    assert.deepEqual(observed[1], observed[0], 'retry must preserve operation id and logical payload exactly');
  });
});

test('cloud sync calls fail closed without a session and never start a request', async () => {
  const { fetchSharedSnapshot, pullSharedChanges, applySharedChanges } = await import('./sharedSync');
  let requests = 0;
  await withMockedSharedFetch(async () => {
    requests += 1;
    return new Response('{}', { status: 200 });
  }, async () => {
    await assert.rejects(fetchSharedSnapshot(null), /ابتدا وارد فضای کاری مشترک شوید/);
    await assert.rejects(pullSharedChanges(0, null), /نشست مشترک معتبر نیست/);
    await assert.rejects(
      applySharedChanges([{ record_key: 'journals', expected_version: 0, data: [] }], null, 'a3000000-0000-4000-8000-000000000003'),
      /نشست مشترک معتبر نیست/,
    );
    assert.equal(requests, 0, 'missing sessions must not issue cloud requests');
  });
});

test('apply surfaces expired or revoked session responses without converting them to success', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  await withMockedSharedFetch(async (_url, init) => {
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    return new Response(JSON.stringify({
      error: 'نشست معتبر نیست؛ دوباره وارد شوید.',
      code: 'SESSION_INVALID',
    }), { status: 401, headers: { 'content-type': 'application/json' } });
  }, async () => {
    await assert.rejects(
      applySharedChanges([{ record_key: 'journals', expected_version: 4, data: [] }], testSession, 'a4000000-0000-4000-8000-000000000004'),
      (error: unknown) => {
        const failure = error as Error & { status?: number; code?: string };
        assert.equal(failure.status, 401);
        assert.equal(failure.code, 'SESSION_INVALID');
        return true;
      },
    );
  });
});


test('logout clears the cached bearer session even when the revoke request is interrupted', async () => {
  const { logoutSharedDevice } = await import('./sharedSync');
  const removed: string[] = [];
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { removeItem: (key: string) => { removed.push(key); } } },
  });
  try {
    await withMockedSharedFetch(async (_url, init) => {
      assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
      throw new TypeError('simulated revoke network interruption');
    }, async () => {
      await assert.rejects(logoutSharedDevice(testSession), /simulated revoke network interruption/);
      assert.deepEqual(removed, ['hesab_shared_session_v1']);
    });
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});


test('a committed apply with a lost response is safely replayed by the same operation receipt', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  const receipts = new Map<string, { status: string; operation_id: string; records: Array<{ record_key: 'journals'; version: number }> }>();
  const observed: string[] = [];
  let serverCommits = 0;
  let attempts = 0;
  await withMockedSharedFetch(async (_url, init) => {
    attempts += 1;
    const body = JSON.parse(String(init.body)) as {
      operation_id: string;
      changes: Array<{ record_key: string; expected_version: number; data: unknown }>;
    };
    observed.push(JSON.stringify(body));
    const prior = receipts.get(body.operation_id);
    if (prior) {
      return new Response(JSON.stringify({ result: prior }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    // Model the server committing atomically before the response is lost in transit.
    const committed = {
      status: 'applied',
      operation_id: body.operation_id,
      records: [{ record_key: 'journals' as const, version: 9 }],
    };
    receipts.set(body.operation_id, committed);
    serverCommits += 1;
    throw new TypeError('simulated response loss after server commit');
  }, async () => {
    const changes = [{ record_key: 'journals' as const, expected_version: 8, data: [{ id: 'phase4-probe' }] }];
    const operationId = 'a5000000-0000-4000-8000-000000000005';
    await assert.rejects(applySharedChanges(changes, testSession, operationId), /response loss after server commit/);
    const retry = await applySharedChanges(changes, testSession, operationId);
    assert.equal(retry.status, 'applied');
    assert.equal(retry.records?.[0]?.version, 9);
    assert.equal(attempts, 2);
    assert.equal(serverCommits, 1, 'server-side receipt must prevent a duplicate commit');
    assert.equal(observed[0], observed[1], 'retry must preserve the exact operation and payload');
  });
});

test('a live-style 409 apply conflict is surfaced with details and is not converted into success', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  let requests = 0;
  await withMockedSharedFetch(async (_url, init) => {
    requests += 1;
    const body = JSON.parse(String(init.body)) as { operation_id: string };
    assert.equal(body.operation_id, 'a6000000-0000-4000-8000-000000000006');
    return new Response(JSON.stringify({
      success: false,
      conflict: {
        record_key: 'journals',
        expected_version: 8,
        actual_version: 10,
      },
    }), { status: 409, headers: { 'content-type': 'application/json' } });
  }, async () => {
    await assert.rejects(
      applySharedChanges(
        [{ record_key: 'journals', expected_version: 8, data: [{ id: 'conflicting-write' }] }],
        testSession,
        'a6000000-0000-4000-8000-000000000006',
      ),
      (error: unknown) => {
        const failure = error as Error & { status?: number; details?: unknown };
        assert.equal(failure.status, 409);
        assert.deepEqual(failure.details, {
          record_key: 'journals',
          expected_version: 8,
          actual_version: 10,
        });
        return true;
      },
    );
    assert.equal(requests, 1, 'a rejected immutable batch is not silently replayed by the API client');
  });
});


test('bank reconciliation cloud apply uses the authenticated session and stable operation receipt', async () => {
  const { applyBankReconciliationBatch } = await import('./sharedSync');
  const payload = [{
    session_id: 'bank-session-1',
    schema_version: 1 as const,
    baseline: { sessionId: 'bank-session-1', rows: [], summary: {} },
    review_events: [],
  }];
  await withMockedSharedFetch(async (_url, init) => {
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    assert.deepEqual(JSON.parse(String(init.body)), {
      action: 'bank_reconciliation_apply',
      operation_id: 'a7000000-0000-4000-8000-000000000007',
      sessions: payload,
    });
    return new Response(JSON.stringify({
      success: true,
      result: { status: 'applied', operation_id: 'a7000000-0000-4000-8000-000000000007', new_sessions: 1, new_review_events: 0 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await applyBankReconciliationBatch(payload, 'a7000000-0000-4000-8000-000000000007', testSession);
    assert.equal(result.status, 'applied');
    assert.equal(result.new_sessions, 1);
  });
});

test('bank reconciliation cloud pull preserves the durable cursor and paginates', async () => {
  const { pullBankReconciliationChanges } = await import('./sharedSync');
  await withMockedSharedFetch(async (_url, init) => {
    assert.equal(new Headers(init.headers).get('authorization'), `Bearer ${testSession.token}`);
    assert.deepEqual(JSON.parse(String(init.body)), { action: 'bank_reconciliation_pull', cursor: 15 });
    return new Response(JSON.stringify({
      success: true,
      changes: [{ event_id: 16, session_id: 'bank-session-1', event_type: 'review_event', payload: { eventId: 'review-1' } }],
      cursor: 16,
      has_more: true,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, async () => {
    const result = await pullBankReconciliationChanges(15, testSession);
    assert.deepEqual(result, {
      changes: [{ event_id: 16, session_id: 'bank-session-1', event_type: 'review_event', payload: { eventId: 'review-1' } }],
      cursor: 16,
      hasMore: true,
    });
  });
});


test('an invalid in-flight session is cleared without deleting a newer replacement session', async () => {
  const { applySharedChanges } = await import('./sharedSync');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let cachedSession = JSON.stringify(testSession);
  const removed: string[] = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => key === 'hesab_shared_session_v1' ? cachedSession : null,
      removeItem: (key: string) => {
        removed.push(key);
        if (key === 'hesab_shared_session_v1') cachedSession = '';
      },
    } },
  });
  const invalidResponse = async () => new Response(JSON.stringify({
    error: 'نشست معتبر نیست؛ دوباره وارد شوید.',
    code: 'SESSION_INVALID',
  }), { status: 401, headers: { 'content-type': 'application/json' } });
  try {
    await withMockedSharedFetch(invalidResponse, async () => {
      await assert.rejects(
        applySharedChanges([{ record_key: 'journals', expected_version: 4, data: [] }], testSession, 'a8000000-0000-4000-8000-000000000008'),
        (error: unknown) => (error as Error & { status?: number }).status === 401,
      );
    });
    assert.equal(cachedSession, '');
    assert.deepEqual(removed, ['hesab_shared_session_v1']);

    const newerSession = { ...testSession, token: 'newer-session-token' };
    cachedSession = JSON.stringify(newerSession);
    await withMockedSharedFetch(invalidResponse, async () => {
      await assert.rejects(
        applySharedChanges([{ record_key: 'journals', expected_version: 4, data: [] }], testSession, 'a9000000-0000-4000-8000-000000000009'),
        (error: unknown) => (error as Error & { status?: number }).status === 401,
      );
    });
    assert.deepEqual(JSON.parse(cachedSession), newerSession, 'a late 401 from an older request must not clear a newer login');
    assert.deepEqual(removed, ['hesab_shared_session_v1']);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
