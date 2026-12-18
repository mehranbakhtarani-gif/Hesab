import test from 'node:test';
import assert from 'node:assert/strict';
import { hasClosedPeriodMutation } from './closedPeriodMutation';

const locked = (date: string) => date.startsWith('1404/');

test('blocks adding a document dated in a locked fiscal year', () => {
  assert.equal(hasClosedPeriodMutation([], [{ id: 'new', date: '1404/03/01' }], locked), true);
});

test('blocks edits and deletions of documents in a locked fiscal year', () => {
  const previous = [{ id: 'a', date: '1404/02/01', memo: 'old' }];
  assert.equal(hasClosedPeriodMutation(previous, [{ ...previous[0], memo: 'new' }], locked), true);
  assert.equal(hasClosedPeriodMutation(previous, [], locked), true);
});

test('blocks moving a document into or out of a locked fiscal year', () => {
  assert.equal(
    hasClosedPeriodMutation([{ id: 'a', date: '1403/12/29' }], [{ id: 'a', date: '1404/01/01' }], locked),
    true,
  );
  assert.equal(
    hasClosedPeriodMutation([{ id: 'a', date: '1404/01/01' }], [{ id: 'a', date: '1403/12/29' }], locked),
    true,
  );
});

test('allows unchanged locked-year documents and changes in open years', () => {
  const lockedDocument = { id: 'a', date: '1404/02/01', memo: 'same' };
  assert.equal(hasClosedPeriodMutation([lockedDocument], [{ ...lockedDocument }], locked), false);
  assert.equal(
    hasClosedPeriodMutation([{ id: 'b', date: '1403/02/01', memo: 'old' }], [{ id: 'b', date: '1403/02/01', memo: 'new' }], locked),
    false,
  );
});


test('uses cheque dueDate when checking locked fiscal periods', () => {
  const previous: Array<{ id: string; dueDate: string; amount: number }> = [];
  const next = [{ id: 'cheque-1', dueDate: '1404/06/15', amount: 250000 }];
  assert.equal(
    hasClosedPeriodMutation(previous, next, locked, (row) => (row as { dueDate: string }).dueDate),
    true,
  );
});
