import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWorkspaceFolderSnapshot, selectNewestBackupFiles } from './workspaceFolder';

test('workspace folder snapshot accepts a supported complete backup envelope', () => {
  const snapshot = { version: 5, exportedAt: new Date().toISOString(), journals: [], invoices: [] };
  assert.deepEqual(parseWorkspaceFolderSnapshot(JSON.stringify(snapshot)), snapshot);
});

test('workspace folder snapshot rejects unsupported versions and malformed JSON', () => {
  assert.throws(() => parseWorkspaceFolderSnapshot('{broken'));
  assert.throws(() => parseWorkspaceFolderSnapshot(JSON.stringify({ version: 4, exportedAt: new Date().toISOString() })));
  assert.throws(() => parseWorkspaceFolderSnapshot(JSON.stringify([])));
});

test('workspace folder snapshot rejects empty or oversized content', () => {
  assert.throws(() => parseWorkspaceFolderSnapshot(''));
});


test('local backup archive keeps only the three newest backup files and ignores unrelated files', () => {
  const files = [
    { name: 'hesab-backup-old.bhesab.enc.json', lastModified: 1 },
    { name: 'hesab-backup-2.bhesab.enc.json', lastModified: 2 },
    { name: 'hesab-backup-3.bhesab.enc.json', lastModified: 3 },
    { name: 'hesab-backup-4.bhesab.enc.json', lastModified: 4 },
    { name: 'hesab-workspace.json', lastModified: 99 },
  ];
  assert.deepEqual(selectNewestBackupFiles(files).map((file) => file.name), [
    'hesab-backup-4.bhesab.enc.json',
    'hesab-backup-3.bhesab.enc.json',
    'hesab-backup-2.bhesab.enc.json',
  ]);
});
