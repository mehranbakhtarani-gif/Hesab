import assert from 'node:assert/strict';
import test from 'node:test';
import { RBAC_ROLE_PRESETS, USER_ROLE_LABELS } from './accountingData';
import { ROLE_ALLOWED_TABS } from './enterpriseEngines';

test('supervisor can manage backups but cannot mutate accounting or company settings', () => {
  const permissions = RBAC_ROLE_PRESETS.supervisor;
  assert.equal(permissions.canManageBackups, true);
  assert.equal(permissions.canCreateVoucher, false);
  assert.equal(permissions.canFinalizeVoucher, false);
  assert.equal(permissions.canIssueInvoice, false);
  assert.equal(permissions.canEditInventory, false);
  assert.equal(permissions.canManageTreasury, false);
  assert.equal(permissions.canManageCurrencies, false);
  assert.equal(permissions.canManageSettings, false);
  assert.equal(permissions.canDeleteRecords, false);
  assert.equal(USER_ROLE_LABELS.supervisor, 'سوپروایزر پشتیبان');
  assert.deepEqual(ROLE_ALLOWED_TABS.supervisor, ['overview', 'reports', 'audit', 'settings']);
});

test('finance managers retain full-backup permission', () => {
  assert.equal(RBAC_ROLE_PRESETS.chief_accountant.canManageBackups, true);
  assert.equal(RBAC_ROLE_PRESETS.cfo.canManageBackups, true);
});
