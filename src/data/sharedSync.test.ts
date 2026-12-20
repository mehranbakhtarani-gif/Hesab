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
  assert.equal(SHARED_RECORD_KEYS.includes('followupNotes' as never), false);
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
