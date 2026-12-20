import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackupRootSafely, validateBackupPayload } from './backupValidation';
import { createFullBackupSnapshot } from './storage';

test('Backup parser removes prototype-sensitive keys recursively', () => {
  const parsed = parseBackupRootSafely(
    '{"version":3,"safe":{"value":1},"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"prototype":2}}'
  );
  assert.deepEqual(parsed, { version: 3, safe: { value: 1 }, nested: {} });
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
});

test('Backup parser rejects invalid JSON and non-object roots', () => {
  assert.throws(() => parseBackupRootSafely('{broken'));
  assert.throws(() => parseBackupRootSafely('[]'));
  assert.throws(() => parseBackupRootSafely('null'));
});

test('Backup validation accepts partial legacy backups and valid supplied fields', () => {
  assert.equal(validateBackupPayload({ journals: [], invoices: [], version: 5 }), true);
  assert.equal(validateBackupPayload({ company: { name: 'Company' }, userPrefs: {}, exportedAt: '2026-12-20' }), true);
  assert.equal(validateBackupPayload({ pinnedInvoices: ['INV-1'], lockedFiscalYears: ['1405'] }), true);
  assert.equal(validateBackupPayload({}), true);
});

test('Backup validation rejects malformed supplied collections and settings', () => {
  assert.equal(validateBackupPayload({ journals: {} }), false);
  assert.equal(validateBackupPayload({ invoices: null }), false);
  assert.equal(validateBackupPayload({ fifoLayers: '[]' }), false);
  assert.equal(validateBackupPayload({ journals: [null] }), false);
  assert.equal(validateBackupPayload({ invoices: ['not-a-record'] }), false);
  assert.equal(validateBackupPayload({ fifoLayers: [[{ id: 'nested' }]] }), false);
  assert.equal(validateBackupPayload({ company: [] }), false);
  assert.equal(validateBackupPayload({ userPrefs: null }), false);
  assert.equal(validateBackupPayload({ invoices: [{ items: [null] }] }), false);
  assert.equal(validateBackupPayload({ invoices: [{ items: 'not-an-array' }] }), false);
  assert.equal(validateBackupPayload({ journals: [{ lineItems: [{ debit: Infinity }] }] }), false);
  assert.equal(validateBackupPayload({ inventory: [{ fifoLayers: [{ id: 'layer' }] }] }), true);
  assert.equal(validateBackupPayload({ inventory: [{ fifoLayers: [[{ id: 'nested' }]] }] }), false);
  assert.equal(validateBackupPayload({ bomFormulas: [{ components: [{ sku: 'A' }] }] }), true);
  assert.equal(validateBackupPayload({ invoiceSettings: { columnOrder: [null] } }), false);
  assert.equal(validateBackupPayload({ invoices: [{ items: [{ value: 1 }] }] }), true);
});

test('Backup validation rejects malformed primitive arrays and metadata', () => {
  assert.equal(validateBackupPayload({ pinnedInvoices: [42] }), false);
  assert.equal(validateBackupPayload({ lockedFiscalYears: [null] }), false);
  assert.equal(validateBackupPayload({ version: 0 }), false);
  assert.equal(validateBackupPayload({ version: 5.5 }), false);
  assert.equal(validateBackupPayload({ exportedAt: 123 }), false);
  assert.equal(validateBackupPayload({ role: {} }), false);
  assert.equal(validateBackupPayload({ journals: [] }), true);
});


test('new backups never export device pairing credentials and legacy peer data is ignored', () => {
  const snapshot = createFullBackupSnapshot() as unknown as Record<string, unknown>;
  assert.equal('pairedPeers' in snapshot, false);
  // Older backups may contain peer tokens; the restore validator treats this
  // legacy field as an ignored extension rather than restoring credentials.
  assert.equal(validateBackupPayload({ version: 5, pairedPeers: [{ outboundToken: 'secret', inboundToken: 'secret' }] }), true);
});


test('Backup validation accepts a well-formed bank reconciliation session and rejects broken pointers', () => {
  const session = {
    version: 1,
    sourceFileName: 'statement.csv',
    savedAt: '2026-12-20T00:00:00.000Z',
    report: {
      sessionId: 'bank-recon-1',
      createdAt: '2026-12-20T00:00:00.000Z',
      bankAccountCode: '10201',
      rows: [{ statementLine: { id: 's-1' }, reviewStatus: 'confirmed', reviewedBy: 'auditor', reviewedAt: '2026-12-20T00:00:00.000Z' }],
      unmatchedBookLines: [],
      summary: { statementLineCount: 1, pendingReviewCount: 0 },
    },
  };
  assert.equal(validateBackupPayload({ bankReconciliation: { version: 1, lastSessionId: 'bank-recon-1', sessions: [session] } }), true);
  assert.equal(validateBackupPayload({ bankReconciliation: { version: 1, lastSessionId: 'different-id', sessions: [session] } }), false);
  assert.equal(validateBackupPayload({ bankReconciliation: { version: 1, lastSessionId: 'bank-recon-1', sessions: [{ ...session, report: { ...session.report, rows: {} } }] } }), false);
  assert.equal(validateBackupPayload({ bankReconciliation: { version: 1, lastSessionId: null, sessions: [] } }), true);
  assert.equal(validateBackupPayload({ bankReconciliation: { version: 1, lastSessionId: 'bank-recon-1', sessions: [session, session] } }), false);
});
