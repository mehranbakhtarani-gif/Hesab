import test from 'node:test';
import assert from 'node:assert/strict';
import { persistPeerHandoffBeforeSend } from './syncDelivery';

test('durable peer handoff is persisted before network send can produce an ACK', async () => {
  const events: string[] = [];
  await persistPeerHandoffBeforeSend(
    async () => { await Promise.resolve(); events.push('persisted'); },
    () => { events.push('sent'); },
  );
  assert.deepEqual(events, ['persisted', 'sent']);
});

test('failed durable handoff prevents sending the packet', async () => {
  let sent = false;
  await assert.rejects(() => persistPeerHandoffBeforeSend(
    async () => { throw new Error('IndexedDB write failed'); },
    () => { sent = true; },
  ), /IndexedDB write failed/);
  assert.equal(sent, false);
});

test('failed network send happens after durable handoff and can be marked retryable', async () => {
  const events: string[] = [];
  await assert.rejects(() => persistPeerHandoffBeforeSend(
    () => { events.push('persisted'); },
    () => { events.push('send-attempt'); throw new Error('network offline'); },
  ), /network offline/);
  assert.deepEqual(events, ['persisted', 'send-attempt']);
});
