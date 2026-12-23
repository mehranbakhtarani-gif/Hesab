import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverResolvingPeerConflicts, type RecoveringPeerConflict } from './peerConflictRecovery';

function resolvingConflict(payload: unknown = [{ id: 'invoice-1', amount: 120 }]): RecoveringPeerConflict {
  return {
    id: 'p2p-operation-1',
    recordKey: 'billion_hesab_invoices_v2',
    status: 'resolving',
    resolution: {
      choice: 'remote',
      chosenPayload: payload,
      startedAt: '2026-12-23T00:00:00.000Z',
    },
  };
}

test('replays a resolving intent by committing the selected payload before finalization', async () => {
  const calls: string[] = [];
  const payload = [{ id: 'invoice-1', amount: 120 }];
  const result = await recoverResolvingPeerConflicts({
    conflicts: [resolvingConflict(payload)],
    isPayloadValid: () => true,
    commitPayload: async (key, value) => { calls.push(`commit:${key}`); assert.deepEqual(value, payload); },
    finalizeConflict: async (id) => { calls.push(`finalize:${id}`); },
  });

  assert.deepEqual(calls, ['commit:billion_hesab_invoices_v2', 'finalize:p2p-operation-1']);
  assert.deepEqual(result.replayedConflictIds, ['p2p-operation-1']);
  assert.deepEqual(result.recoveredValues, { billion_hesab_invoices_v2: payload });
});

test('a failure before the business commit leaves the conflict unfinalized', async () => {
  let finalized = false;
  await assert.rejects(recoverResolvingPeerConflicts({
    conflicts: [resolvingConflict()],
    isPayloadValid: () => true,
    commitPayload: async () => { throw new Error('IndexedDB transaction aborted'); },
    finalizeConflict: async () => { finalized = true; },
  }), /transaction aborted/);
  assert.equal(finalized, false);
});

test('a crash after commit but before finalization is safely replayable', async () => {
  const conflict = resolvingConflict();
  let commits = 0;
  let finalizeAttempts = 0;
  const dependencies = {
    conflicts: [conflict],
    isPayloadValid: () => true,
    commitPayload: async () => { commits += 1; },
    finalizeConflict: async () => {
      finalizeAttempts += 1;
      if (finalizeAttempts === 1) throw new Error('journal finalization interrupted');
    },
  };

  await assert.rejects(recoverResolvingPeerConflicts(dependencies), /finalization interrupted/);
  const retry = await recoverResolvingPeerConflicts(dependencies);

  assert.equal(commits, 2, 'the selected payload is re-committed idempotently');
  assert.equal(finalizeAttempts, 2);
  assert.deepEqual(retry.replayedConflictIds, [conflict.id]);
});

test('an invalid selected payload fails closed without committing or finalizing', async () => {
  let committed = false;
  let finalized = false;
  await assert.rejects(recoverResolvingPeerConflicts({
    conflicts: [resolvingConflict({ invalid: true })],
    isPayloadValid: () => false,
    commitPayload: async () => { committed = true; },
    finalizeConflict: async () => { finalized = true; },
  }), /معتبر نیست/);
  assert.equal(committed, false);
  assert.equal(finalized, false);
});

test('open and resolved conflicts are not replayed', async () => {
  let commits = 0;
  const open = { ...resolvingConflict(), id: 'open', status: 'open' as const };
  const resolved = { ...resolvingConflict(), id: 'resolved', status: 'resolved' as const };
  const result = await recoverResolvingPeerConflicts({
    conflicts: [open, resolved],
    isPayloadValid: () => true,
    commitPayload: async () => { commits += 1; },
    finalizeConflict: async () => undefined,
  });
  assert.equal(commits, 0);
  assert.deepEqual(result.replayedConflictIds, []);
});
