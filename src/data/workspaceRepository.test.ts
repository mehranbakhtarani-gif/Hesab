import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import Dexie from 'dexie';
import { closeHesabDatabase, openHesabDatabase } from './db';
import {
  createHesabBackup,
  createJournalAtomically,
  initializeHesabWorkspace,
  restoreHesabBackup,
} from './workspaceRepository';
import type { JournalEntry } from '../types';

const testJournal: JournalEntry = {
  id: 'TEST-JOURNAL-ATOMIC-001',
  date: '۱۴۰۵/۰۹/۲۶',
  description: 'سند آزمایشی تست تراکنش',
  debit: 125000,
  credit: 125000,
  status: 'draft',
  lines: [
    { accountCode: '101', accountTitle: 'وجه نقد', amount: '+125000', side: 'BD' },
    { accountCode: '301', accountTitle: 'سرمایه', amount: '-125000', side: 'BS' },
  ],
};

test('workspace persistence, journal atomicity, and backup restore round-trip', async () => {
  closeHesabDatabase();
  await Dexie.delete('hesab_local_first');

  try {
    await initializeHesabWorkspace();
    const db = await openHesabDatabase();

    await createJournalAtomically(testJournal, 'accountant');
    assert.equal((await db.journals.get(testJournal.id))?.status, 'draft');
    assert.equal(await db.auditEvents.where('entityId').equals(testJournal.id).count(), 1);
    assert.equal(await db.outbox.where('entityId').equals(testJournal.id).count(), 1);

    const invalidJournal = {
      ...testJournal,
      id: 'TEST-JOURNAL-UNBALANCED',
      credit: 124999,
    };
    await assert.rejects(
      createJournalAtomically(invalidJournal, 'accountant'),
      /نامتوازن/,
    );
    assert.equal(await db.journals.get(invalidJournal.id), undefined);
    assert.equal(await db.outbox.where('entityId').equals(invalidJournal.id).count(), 0);

    const backup = await createHesabBackup('manual');
    const laterJournal = { ...testJournal, id: 'TEST-JOURNAL-AFTER-BACKUP' };
    await createJournalAtomically(laterJournal, 'accountant');
    assert.ok(await db.journals.get(laterJournal.id));

    const restored = await restoreHesabBackup(backup, 'manager');
    assert.ok(restored.journals.some((entry) => entry.id === testJournal.id));
    assert.ok(!restored.journals.some((entry) => entry.id === laterJournal.id));
    assert.equal(await db.backups.where('reason').equals('pre_restore').count(), 1);
    assert.ok(await db.auditEvents.where('entityId').equals('workspace.restore').count());
  } finally {
    closeHesabDatabase();
    await Dexie.delete('hesab_local_first');
  }
});
