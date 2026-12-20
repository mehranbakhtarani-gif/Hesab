import assert from 'node:assert/strict';
import test from 'node:test';
import { isTabAllowedForRole } from './enterpriseEngines';

test('supervisor remains backup-only even when module expansion is enabled', () => {
  assert.equal(isTabAllowedForRole('ledger', 'supervisor', true), false);
  assert.equal(isTabAllowedForRole('inventory', 'supervisor', true), false);
  assert.equal(isTabAllowedForRole('overview', 'supervisor', true), false);
  assert.equal(isTabAllowedForRole('reports', 'supervisor', true), false);
  assert.equal(isTabAllowedForRole('audit', 'supervisor', true), false);
  assert.equal(isTabAllowedForRole('settings', 'supervisor', true), true);
});

test('module expansion remains available to non-supervisor roles', () => {
  assert.equal(isTabAllowedForRole('ledger', 'chief_accountant', true), true);
});
