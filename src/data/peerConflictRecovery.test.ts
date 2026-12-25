import test from 'node:test';
import assert from 'node:assert/strict';
import { createPeerConflictResolutionOperationId, recoverResolvingPeerConflicts, resolveDurablePeerConflict, type RecoveringPeerConflict } from './peerConflictRecovery';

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


test('durable conflict resolution persists intent before commit and finalizes only after commit', async () => {
  const calls: string[] = [];
  const payload = [{ id: 'invoice-1', amount: 120 }];
  const result = await resolveDurablePeerConflict({
    conflictId: 'conflict-ordered',
    recordKey: 'billion_hesab_invoices_v2',
    localPayload: [{ id: 'invoice-1', amount: 100 }],
    remotePayload: payload,
    choice: 'remote',
  }, {
    isPayloadValid: (_key, value) => Array.isArray(value),
    beginResolution: async (id, choice) => {
      calls.push('intent');
      return {
        id,
        recordKey: 'billion_hesab_invoices_v2',
        status: 'resolving',
        resolution: { choice, chosenPayload: payload, startedAt: '2026-12-23T00:00:00.000Z' },
      };
    },
    commitPayload: async (_key, value) => {
      calls.push('commit');
      assert.deepEqual(value, payload);
    },
    finalizeConflict: async () => { calls.push('finalize'); },
  });

  assert.deepEqual(calls, ['intent', 'commit', 'finalize']);
  assert.deepEqual(result, {
    conflictId: 'conflict-ordered',
    recordKey: 'billion_hesab_invoices_v2',
    choice: 'remote',
    chosenPayload: payload,
  });
});

test('durable conflict commit failure never finalizes the persisted intent', async () => {
  const calls: string[] = [];
  await assert.rejects(resolveDurablePeerConflict({
    conflictId: 'conflict-retry',
    recordKey: 'billion_hesab_invoices_v2',
    localPayload: [{ id: 'invoice-1', amount: 100 }],
    remotePayload: [{ id: 'invoice-1', amount: 120 }],
    choice: 'local',
  }, {
    isPayloadValid: (_key, value) => Array.isArray(value),
    beginResolution: async (id, choice) => {
      calls.push('intent');
      return {
        id,
        recordKey: 'billion_hesab_invoices_v2',
        status: 'resolving',
        resolution: { choice, chosenPayload: [{ id: 'invoice-1', amount: 100 }], startedAt: '2026-12-23T00:00:00.000Z' },
      };
    },
    commitPayload: async () => {
      calls.push('commit');
      throw new Error('IndexedDB quota exceeded');
    },
    finalizeConflict: async () => { calls.push('finalize'); },
  }), /quota exceeded/);
  assert.deepEqual(calls, ['intent', 'commit']);
});

test('durable conflict resolution rejects a mismatched persisted choice before business commit', async () => {
  let commits = 0;
  let finalizations = 0;
  await assert.rejects(resolveDurablePeerConflict({
    conflictId: 'conflict-choice',
    recordKey: 'billion_hesab_invoices_v2',
    localPayload: [{ id: 'invoice-1', amount: 100 }],
    remotePayload: [{ id: 'invoice-1', amount: 120 }],
    choice: 'local',
  }, {
    isPayloadValid: (_key, value) => Array.isArray(value),
    beginResolution: async (id) => ({
      id,
      recordKey: 'billion_hesab_invoices_v2',
      status: 'resolving',
      resolution: { choice: 'remote', chosenPayload: [{ id: 'invoice-1', amount: 120 }], startedAt: '2026-12-23T00:00:00.000Z' },
    }),
    commitPayload: async () => { commits += 1; },
    finalizeConflict: async () => { finalizations += 1; },
  }), /قصد بازیابی پایدار معتبر نیست/);
  assert.equal(commits, 0);
  assert.equal(finalizations, 0);
});


test('conflict resolution operation IDs are stable and reject blank conflict IDs', () => {
  const first = createPeerConflictResolutionOperationId('conflict/42');
  const retry = createPeerConflictResolutionOperationId(' conflict/42 ');
  assert.equal(first, retry);
  assert.equal(first, 'p2p-conflict-resolution-conflict%2F42');
  assert.throws(() => createPeerConflictResolutionOperationId('   '), /شناسهٔ تعارض/);
});


test('resolution publication is durably queued after business commit and before finalization', async () => {
  const calls: string[] = [];
  const localPayload = [{ id: 'invoice-1', amount: 100 }];
  const remotePayload = [{ id: 'invoice-1', amount: 120 }];
  await resolveDurablePeerConflict({
    conflictId: 'p2p-operation-origin-1',
    recordKey: 'billion_hesab_invoices_v2',
    localPayload,
    remotePayload,
    choice: 'local',
    originDeviceId: 'origin-device',
    operationId: 'origin-1',
  }, {
    isPayloadValid: (_key, value) => Array.isArray(value),
    beginResolution: async (id, choice) => ({
      id,
      recordKey: 'billion_hesab_invoices_v2',
      status: 'resolving',
      resolution: { choice, chosenPayload: localPayload, startedAt: '2026-12-23T00:00:00.000Z' },
    }),
    commitPayload: async () => { calls.push('commit'); },
    publishResolution: async (request) => {
      calls.push('publish');
      assert.equal(request.originDeviceId, 'origin-device');
      assert.deepEqual(request.chosenPayload, localPayload);
    },
    finalizeConflict: async () => { calls.push('finalize'); },
  });
  assert.deepEqual(calls, ['commit', 'publish', 'finalize']);
});

test('restart recovery republishes with the same stable conflict identity before finalization', async () => {
  const calls: string[] = [];
  const conflict = {
    ...resolvingConflict([{ id: 'invoice-1', amount: 120 }]),
    originDeviceId: 'origin-device',
    operationId: 'origin-1',
    localPayload: [{ id: 'invoice-1', amount: 100 }],
    remotePayload: [{ id: 'invoice-1', amount: 120 }],
  };
  const result = await recoverResolvingPeerConflicts({
    conflicts: [conflict],
    isPayloadValid: () => true,
    commitPayload: async () => { calls.push('commit'); },
    publishResolution: async (item, choice, payload) => {
      calls.push('publish');
      assert.equal(item.id, conflict.id);
      assert.equal(choice, 'remote');
      assert.deepEqual(payload, [{ id: 'invoice-1', amount: 120 }]);
    },
    finalizeConflict: async () => { calls.push('finalize'); },
  });
  assert.deepEqual(calls, ['commit', 'publish', 'finalize']);
  assert.deepEqual(result.replayedConflictIds, [conflict.id]);
});
