import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUndoRestoreValues } from './undoStorage';
import { STORAGE_KEYS } from './storage';

test('journal-only undo restores journals without overwriting unrelated business records', () => {
  const journals = [{ id: 'journal-before-undo' }];
  assert.deepEqual(buildUndoRestoreValues({ label: 'journal action', journals }), {
    [STORAGE_KEYS.journals]: journals,
  });
});

test('multi-record undo includes only the explicitly captured transaction slices', () => {
  const pettyCash = [{ id: 'fund-before-undo' }];
  const journals = [{ id: 'journal-before-undo' }];
  const restore = buildUndoRestoreValues({ label: 'petty cash action', pettyCash, journals });
  assert.deepEqual(restore, {
    [STORAGE_KEYS.pettyCash]: pettyCash,
    [STORAGE_KEYS.journals]: journals,
  });
  assert.equal(Object.hasOwn(restore, STORAGE_KEYS.invoices), false);
  assert.equal(Object.hasOwn(restore, STORAGE_KEYS.cheques), false);
});

test('undo can restore operational records that were previously omitted from its snapshot', () => {
  const importDossiers = [{ id: 'import-before-undo' }];
  const dyeLots = [{ id: 'dye-before-undo' }];
  const warehouseSlips = [{ id: 'slip-before-undo' }];
  const installments = [{ id: 'installment-before-undo' }];
  const restore = buildUndoRestoreValues({
    label: 'operational action',
    importDossiers,
    dyeLots,
    warehouseSlips,
    installments,
  });
  assert.deepEqual(restore, {
    [STORAGE_KEYS.importDossiers]: importDossiers,
    [STORAGE_KEYS.dyeLots]: dyeLots,
    [STORAGE_KEYS.warehouseSlips]: warehouseSlips,
    [STORAGE_KEYS.installments]: installments,
  });
});
