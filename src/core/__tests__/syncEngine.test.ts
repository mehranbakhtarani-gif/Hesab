import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareHlc,
  createHlc,
  decodeHlc,
  encodeHlc,
  generateUuidV4,
  receiveHlc,
  tickHlc,
} from '../sync/hlc';
import {
  buildSyncBackupFile,
  mergeBackupIntoLocalState,
  parseSyncBackupJson,
} from '../sync/localFolderMode';
import {
  createSoftDeleteOperation,
  createUpsertOperation,
  materializeRecordsFromOps,
  mergeOperationLogs,
} from '../sync/mergeEngine';
import {
  decodeP2pHandshakePacket,
  encodeP2pHandshakePacket,
} from '../sync/p2pWebRtcMode';
import {
  listSupabaseBackups,
  MAX_SUPABASE_BACKUPS,
  saveSupabaseBackup,
} from '../sync/supabaseBackup';
import { runSupabaseSyncRound } from '../sync/supabaseMode';
import { resetSyncMemoryStoreForTests } from '../sync/syncDb';
import {
  computeNextInvoiceSeq,
  generateNextInvoiceNumber,
} from '../domain/accountingData';
import { generateNextDocNumber } from '../services/appHelpers';
import { PRIMARY_NAV_ITEMS } from '../services/enterpriseEngines';
import { getSyncDeviceShortCode, type SyncOperation } from '../sync/types';

test('HLC maintains monotonic ordering and deterministic deviceId tie-breaking', () => {
  const laptop = createHlc('shop-laptop', 1_700_000_000_000);
  const ehsan = createHlc('ehsan-mobile', 1_700_000_000_000);
  const mehran = createHlc('mehran-mobile', 1_700_000_000_000);

  // Same physical & counter -> deterministic lexicographical deviceId order
  assert.ok(compareHlc(ehsan, mehran) < 0);
  assert.ok(compareHlc(mehran, shopLaptopRef(laptop)) < 0);

  // Tick advances counter when wall clock does not move forward
  const t1 = tickHlc(laptop, 'shop-laptop', 1_700_000_000_000);
  assert.equal(t1.physical, 1_700_000_000_000);
  assert.equal(t1.counter, 1);

  // Receive merges causal clocks
  const r = receiveHlc(ehsan, t1, 'ehsan-mobile', 1_700_000_000_000);
  assert.ok(compareHlc(r, t1) > 0);

  // Encode / decode round-trip preserves exact fields
  const encoded = encodeHlc(r);
  assert.deepEqual(decodeHlc(encoded), r);
});

function shopLaptopRef(h: ReturnType<typeof createHlc>) {
  return h;
}

test('3-device outbox merge is commutative, idempotent, and resolves conflicts per-field without duplication', () => {
  const recordId = generateUuidV4();
  const baseTs = 1_700_000_010_000;

  const opCreate = createUpsertOperation({
    collection: 'invoices',
    recordId,
    deviceId: 'shop-laptop',
    hlc: { physical: baseTs, counter: 0, deviceId: 'shop-laptop' },
    version: 1,
    patch: { customer: 'آقای رضایی', totalIrr: 10_000_000, status: 'پیش‌نویس' },
  });

  // Concurrent edits on two different fields by ehsan-mobile and mehran-mobile
  const opEhsan = createUpsertOperation({
    collection: 'invoices',
    recordId,
    deviceId: 'ehsan-mobile',
    hlc: { physical: baseTs + 50, counter: 0, deviceId: 'ehsan-mobile' },
    version: 2,
    patch: { totalIrr: 12_500_000 },
  });

  const opMehran = createUpsertOperation({
    collection: 'invoices',
    recordId,
    deviceId: 'mehran-mobile',
    hlc: { physical: baseTs + 50, counter: 0, deviceId: 'mehran-mobile' },
    version: 2,
    patch: { status: 'قطعی', note: 'تأیید مهران' },
  });

  // Stale delete from earlier timestamp must NOT wipe newer record
  const opStaleDelete = createSoftDeleteOperation({
    collection: 'invoices',
    recordId,
    deviceId: 'shop-laptop',
    hlc: { physical: baseTs + 10, counter: 0, deviceId: 'shop-laptop' },
    version: 2,
  });

  const orderA = [opCreate, opEhsan, opMehran, opStaleDelete, opEhsan];
  const orderB = [opMehran, opStaleDelete, opCreate, opEhsan, opMehran];

  const logA = mergeOperationLogs([], orderA);
  const logB = mergeOperationLogs([], orderB);

  assert.equal(logA.mergedOps.length, 4);
  assert.equal(logB.mergedOps.length, 4);
  assert.equal(logA.duplicatesSkipped, 1);

  const matA = materializeRecordsFromOps(logA.mergedOps);
  const matB = materializeRecordsFromOps(logB.mergedOps);

  const recA = matA.records.get(`invoices:${recordId}`);
  const recB = matB.records.get(`invoices:${recordId}`);

  assert.ok(recA && recB);
  assert.deepEqual(recA.payload, recB.payload);
  assert.equal(recA.payload.customer, 'آقای رضایی');
  assert.equal(recA.payload.totalIrr, 12_500_000);
  assert.equal(recA.payload.status, 'قطعی');
  assert.equal(recA.payload.note, 'تأیید مهران');
  assert.equal(recA.deleted, false);
});

test('Local backup JSON export/import preserves newer local changes without overwriting', async () => {
  await resetSyncMemoryStoreForTests();
  const recordId = generateUuidV4();

  const olderOp = createUpsertOperation({
    collection: 'parties',
    recordId,
    deviceId: 'ehsan-mobile',
    hlc: { physical: 1_700_000_001_000, counter: 0, deviceId: 'ehsan-mobile' },
    version: 1,
    patch: { name: 'نسخه قدیمی', creditLimit: 100 },
  });
  const newerLocalOp = createUpsertOperation({
    collection: 'parties',
    recordId,
    deviceId: 'shop-laptop',
    hlc: { physical: 1_700_000_009_000, counter: 0, deviceId: 'shop-laptop' },
    version: 2,
    patch: { name: 'نسخه جدید مغازه', creditLimit: 500 },
  });

  const backupFile = buildSyncBackupFile({
    sourceDeviceId: 'ehsan-mobile',
    hlc: olderOp.hlc,
    records: Array.from(materializeRecordsFromOps([olderOp]).records.values()),
    operations: [olderOp],
  });

  const parsed = parseSyncBackupJson(JSON.stringify(backupFile));
  const localRecords = Array.from(materializeRecordsFromOps([newerLocalOp]).records.values());

  const merged = mergeBackupIntoLocalState({
    backup: parsed,
    localRecords,
    localOps: [newerLocalOp],
  });

  const finalRec = merged.nextRecords.find((r) => r.id === recordId);
  assert.ok(finalRec);
  assert.equal(finalRec.payload.name, 'نسخه جدید مغازه');
  assert.equal(finalRec.payload.creditLimit, 500);
  assert.ok(merged.summary.newerLocalKept >= 1);
});

test('Supabase sync round pulls remote deltas, merges cleanly, and pushes pending local ops', async () => {
  const localOp = createUpsertOperation({
    collection: 'inventory',
    recordId: 'sku-local-1',
    deviceId: 'shop-laptop',
    hlc: { physical: 1_700_000_020_000, counter: 0, deviceId: 'shop-laptop' },
    version: 1,
    patch: { qtyOnHand: 42 },
  });

  const remoteRow = {
    op_id: generateUuidV4(),
    collection: 'inventory',
    record_id: 'sku-remote-2',
    device_id: 'mehran-mobile',
    updated_at: encodeHlc({ physical: 1_700_000_025_000, counter: 0, deviceId: 'mehran-mobile' }),
    hlc: { physical: 1_700_000_025_000, counter: 0, deviceId: 'mehran-mobile' },
    version: 1,
    type: 'upsert',
    patch: { qtyOnHand: 18 },
    created_at_iso: new Date().toISOString(),
  };

  let pushedBody: unknown[] = [];
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') {
      return new Response(JSON.stringify([remoteRow]), { status: 200 });
    }
    pushedBody = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    return new Response(null, { status: 201 });
  }) as typeof fetch;

  const result = await runSupabaseSyncRound({
    config: {
      url: 'https://example.supabase.co',
      anonKey: 'anon-key-placeholder-123456',
      tableName: 'billion_hesab_sync_ops',
      autoSync: true,
    },
    lastSyncedAt: null,
    localOps: [localOp as SyncOperation],
    localRecords: Array.from(materializeRecordsFromOps([localOp]).records.values()),
    fetchImpl: mockFetch,
  });

  assert.equal(result.pulledOpsCount, 1);
  assert.equal(result.pushedOpsCount, 1);
  assert.equal(pushedBody.length, 1);
  assert.equal(result.nextRecords.length, 2);
  assert.ok(result.mergedOps.every((op) => op.syncedToSupabase));
});

test('P2P handshake packet encodes and decodes compact Offer/Answer safely offline', () => {
  const offerStr = encodeP2pHandshakePacket({
    v: 1,
    kind: 'offer',
    deviceId: 'shop-laptop',
    createdAtIso: '2026-12-25T16:00:00.000Z',
    sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\n',
  });
  assert.ok(offerStr.startsWith('BH1.'));
  const decoded = decodeP2pHandshakePacket(offerStr);
  assert.equal(decoded.kind, 'offer');
  assert.equal(decoded.deviceId, 'shop-laptop');
  assert.throws(() => decodeP2pHandshakePacket('invalid-code'));
});

test('Supabase rolling backup storage keeps strictly the 3 newest backups and prunes older ones', async () => {
  const store: Array<Record<string, unknown>> = [];
  const config = {
    url: 'https://example.supabase.co',
    anonKey: 'sb_publishable_1234567890abcdef',
    tableName: 'billion_hesab_sync_ops',
    autoSync: true,
  };

  const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();

    if (method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      store.push(body);
      return new Response(null, { status: 201 });
    }

    if (method === 'GET') {
      const sorted = [...store].sort((a, b) =>
        String(b.created_at_iso).localeCompare(String(a.created_at_iso))
      );
      return new Response(JSON.stringify(sorted), { status: 200 });
    }

    if (method === 'DELETE') {
      const idMatch = urlStr.match(/id=eq\.([^&]+)/);
      const targetId = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const idx = store.findIndex((row) => row.id === targetId);
      if (idx >= 0) store.splice(idx, 1);
      return new Response(null, { status: 204 });
    }

    return new Response(null, { status: 405 });
  }) as typeof fetch;

  assert.equal(MAX_SUPABASE_BACKUPS, 3);

  const savedLabels: string[] = [];
  for (let i = 1; i <= 5; i += 1) {
    const hlc = { physical: 1_700_000_000_000 + i * 60_000, counter: 0, deviceId: 'shop-laptop' as const };
    const backup = {
      ...buildSyncBackupFile({
        sourceDeviceId: 'shop-laptop',
        hlc,
        records: [],
        operations: [],
      }),
      exportedAtIso: new Date(1_700_000_000_000 + i * 60_000).toISOString(),
    };
    const label = `بکاپ شماره ${i}`;
    savedLabels.push(label);
    const res = await saveSupabaseBackup({
      config,
      backup,
      label,
      fetchImpl: mockFetch,
    });
    assert.equal(res.remainingCount, Math.min(i, 3));
    if (i <= 3) assert.equal(res.deletedCount, 0);
    else assert.equal(res.deletedCount, 1);
  }

  const remaining = await listSupabaseBackups({ config, fetchImpl: mockFetch });
  assert.equal(remaining.length, 3);
  assert.deepEqual(
    remaining.map((r) => r.label),
    [savedLabels[4], savedLabels[3], savedLabels[2]]
  );
});

test('listSupabaseBackups excludes heavy payload column and reports Persian error on missing table', async () => {
  let seenUrl = '';
  const mockFetch = (async (input: string | URL | Request) => {
    seenUrl = String(input);
    return new Response('relation not found', { status: 404 });
  }) as typeof fetch;

  await assert.rejects(
    () =>
      listSupabaseBackups({
        config: {
          url: 'https://example.supabase.co',
          anonKey: 'sb_publishable_1234567890abcdef',
          tableName: 'billion_hesab_sync_ops',
          autoSync: true,
        },
        fetchImpl: mockFetch,
      }),
    /billion_hesab_backups/
  );
  assert.ok(seenUrl.includes('select=id,device_id,label,created_at_iso,size_bytes,records_count,operations_count'));
  assert.ok(!seenUrl.includes('payload'));
});

test('3-device offline document numbering produces collision-free invoice and voucher numbers', () => {
  const lp = getSyncDeviceShortCode('shop-laptop');
  const eh = getSyncDeviceShortCode('ehsan-mobile');
  const mh = getSyncDeviceShortCode('mehran-mobile');
  assert.deepEqual([lp, eh, mh], ['LP', 'EH', 'MH']);

  const seq = computeNextInvoiceSeq(
    [{ invoiceNumber: 'INV-1404-LP-0420' }, { invoiceNumber: 'INV-1404-EH-0425' }],
    418
  );
  assert.equal(seq, 426);

  const invLp = generateNextInvoiceNumber('INV-1404-', seq, lp);
  const invEh = generateNextInvoiceNumber('INV-1404-', seq, eh);
  const invMh = generateNextInvoiceNumber('INV-1404-', seq, mh);
  assert.equal(new Set([invLp, invEh, invMh]).size, 3);
  assert.equal(invEh, 'INV-1404-EH-0426');

  const docLp = generateNextDocNumber([], 0, lp);
  const docEh = generateNextDocNumber([], 0, eh);
  const docMh = generateNextDocNumber([], 0, mh);
  assert.equal(new Set([docLp, docEh, docMh]).size, 3);
  assert.ok(docMh.includes('-MH-'));
});

test('primary navigation menus align with Holoo-standard Persian terminology', () => {
  const labels = PRIMARY_NAV_ITEMS.map((i) => i.label);
  for (const required of ['طرف حساب‌ها', 'انبار و کالا', 'کالا و فاکتورها', 'امور مالی', 'عملیات حسابداری', 'گزارشات']) {
    assert.ok(labels.includes(required), `Missing Holoo menu label: ${required}`);
  }
});

