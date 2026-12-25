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
  const atomicSnapshotCalls = [...edgeSource.matchAll(/admin\\.rpc\\("hesab_shared_snapshot"\\)/g)];
  assert.equal(atomicSnapshotCalls.length, 2, 'bootstrap and retention reset must both use the atomic snapshot RPC');
  assert.equal(edgeSource.includes('admin.from("hesab_records")'), false, 'no non-atomic record-only snapshot query may remain');
});
