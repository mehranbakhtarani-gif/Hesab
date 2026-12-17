import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshInboxPump } from './meshInboxPump';

test('failed application stays queued; successful application is removed', async () => {
  const removed: string[] = [];
  const pump = new MeshInboxPump({
    inbox: async () => ['good','bad'].map(id => ({id,to:'A',senderDeviceId:'B',ciphertext:'opaque'})),
    removeAfterApply: async (_to, id) => { removed.push(id); },
  }, 'A', async m => { if (m.id === 'bad') throw new Error('invalid'); });
  assert.deepEqual(await pump.poll(), {applied:1,failed:1});
  assert.deepEqual(removed, ['good']);
});

test('overlapping polls share one request', async () => {
  let calls = 0;
  const pump = new MeshInboxPump({
    inbox: async () => { calls++; return []; },
    removeAfterApply: async () => {},
  }, 'A', async () => {});
  await Promise.all([pump.poll(),pump.poll()]);
  assert.equal(calls, 1);
});
