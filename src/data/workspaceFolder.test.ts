import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWorkspaceFolderSnapshot } from './workspaceFolder';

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
  assert.throws(() => parseWorkspaceFolderSnapshot('x'.repeat(128 * 1024 * 1024 + 1)));
});
