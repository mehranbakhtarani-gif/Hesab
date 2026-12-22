import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.P2P_E2E_DEV !== 'true', 'Runs against Vite dev so the real WebRTC transport module is loaded.');

const token = 'e2e-shared-pairing-token';

async function openDevice(page: Page) {
  await page.goto('/tests/fixtures/p2p-harness.html');
  await expect(page.locator('#state')).toHaveText('ready');
}

async function pair(a: Page, b: Page, aId: string, bId: string) {
  const offer = await a.evaluate(async ({ aId, bId, token }) =>
    window.p2pHarness.offer(aId, aId, bId, token), { aId, bId, token });
  const answer = await b.evaluate(async ({ offer, aId, bId, token }) =>
    window.p2pHarness.acceptOffer(offer, bId, bId, aId, token), { offer, aId, bId, token });
  await a.evaluate(async ({ answer, aId }) => window.p2pHarness.acceptAnswer(answer, aId), { answer, aId });
  await expect.poll(() => a.evaluate(() => window.p2pHarness.connected())).toContain(bId);
  await expect.poll(() => b.evaluate(() => window.p2pHarness.connected())).toContain(aId);
}

test('three independent devices exchange operations, isolate a dropped peer, and reconnect', async ({ browser }) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  const [managerA, managerB, supervisor] = await Promise.all(contexts.map((context) => context.newPage()));
  try {
    await Promise.all([managerA, managerB, supervisor].map(openDevice));
    await pair(managerA, managerB, 'manager-a', 'manager-b');
    await pair(managerA, supervisor, 'manager-a', 'supervisor-c');

    const operationId = 'three-device-operation-1';
    const packet = {
      type: 'STATE_BATCH', fromDeviceId: 'manager-a', fromName: 'Manager A',
      sentAt: new Date().toISOString(), changes: [
        { storageKey: 'billion_hesab_journals_v2', payload: [{ id: 'journal-a', marker: 'from-manager-a' }] },
      ],
    };
    expect(await managerA.evaluate(({ packet, operationId }) =>
      window.p2pHarness.send('manager-b', operationId, packet), { packet, operationId })).toBe(true);
    expect(await managerA.evaluate(({ packet, operationId }) =>
      window.p2pHarness.send('supervisor-c', operationId, packet), { packet, operationId })).toBe(true);
    await expect.poll(() => managerB.evaluate(() => window.p2pHarness.received.length)).toBe(1);
    await expect.poll(() => supervisor.evaluate(() => window.p2pHarness.received.length)).toBe(1);
    await expect.poll(() => managerA.evaluate(() => window.p2pHarness.acknowledgements.length)).toBe(2);

    const conflictingPacket = (fromDeviceId: string, description: string) => ({
      type: 'STATE_BATCH', fromDeviceId, fromName: fromDeviceId,
      sentAt: new Date().toISOString(), changes: [{
        storageKey: 'billion_hesab_journals_v2',
        payload: [{ id: 'shared-conflict', description }],
      }],
    });
    expect(await managerB.evaluate(({ packet }) =>
      window.p2pHarness.send('manager-a', 'concurrent-manager-edit', packet), {
        packet: conflictingPacket('manager-b', 'manager-b-version'),
      })).toBe(true);
    expect(await supervisor.evaluate(({ packet }) =>
      window.p2pHarness.send('manager-a', 'concurrent-supervisor-edit', packet), {
        packet: conflictingPacket('supervisor-c', 'supervisor-version'),
      })).toBe(true);
    await expect.poll(() => managerA.evaluate(() => window.p2pHarness.conflicts.length)).toBe(2);
    expect(await managerA.evaluate(() => window.p2pHarness.conflicts.map((item) => item.fromDeviceId)))
      .toEqual(expect.arrayContaining(['manager-b', 'supervisor-c']));

    await managerA.evaluate(() => window.p2pHarness.close('manager-b'));
    await expect.poll(() => managerA.evaluate(() => window.p2pHarness.connected())).not.toContain('manager-b');
    const queuedPacket = { ...packet, sentAt: new Date().toISOString() };
    await managerA.evaluate(({ queuedPacket }) =>
      window.p2pHarness.enqueue('offline-pending-operation', 'manager-a', queuedPacket, ['manager-b']),
      { queuedPacket });
    expect(await managerA.evaluate(() => window.p2pHarness.flush())).toBe(0);
    expect(await managerA.evaluate(() => window.p2pHarness.pending('manager-b'))).toHaveLength(1);
    expect(await managerA.evaluate(({ packet }) =>
      window.p2pHarness.send('supervisor-c', 'supervisor-survives-drop', packet), { packet })).toBe(true);
    await expect.poll(() => supervisor.evaluate(() => window.p2pHarness.received.length)).toBe(2);

    await managerB.close();
    await managerA.close();
    const reopenedManagerA = await contexts[0].newPage();
    const reopenedManagerB = await contexts[1].newPage();
    await openDevice(reopenedManagerA);
    await openDevice(reopenedManagerB);
    await pair(reopenedManagerA, reopenedManagerB, 'manager-a', 'manager-b');
    expect(await reopenedManagerA.evaluate(() => window.p2pHarness.pending('manager-b'))).toHaveLength(1);
    expect(await reopenedManagerA.evaluate(() => window.p2pHarness.outbox())).toMatchObject([
      { id: 'offline-pending-operation', targetDeviceIds: ['manager-b'], acknowledgedDeviceIds: [] },
    ]);
    expect(await reopenedManagerA.evaluate(() => window.p2pHarness.flush())).toBe(1);
    await expect.poll(() => reopenedManagerB.evaluate(() => window.p2pHarness.received.length)).toBe(1);
    await expect.poll(() => reopenedManagerA.evaluate(() => window.p2pHarness.pending('manager-b'))).toHaveLength(0);
    await expect.poll(() => reopenedManagerA.evaluate(() => window.p2pHarness.outbox())).toHaveLength(0);
    expect(await reopenedManagerA.evaluate(() => window.p2pHarness.resetStores())).toBeUndefined();
    expect(await reopenedManagerA.evaluate(() => window.p2pHarness.outbox())).toHaveLength(0);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

declare global {
  interface Window {
    p2pHarness: {
      received: Array<unknown>;
      acknowledgements: Array<unknown>;
      conflicts: Array<{ fromDeviceId: string }>;
      connected: () => string[];
      offer: (localId: string, localName: string, remoteId: string, token: string) => Promise<string>;
      acceptOffer: (offer: string, localId: string, localName: string, remoteId: string, token: string) => Promise<string>;
      acceptAnswer: (answer: string, localId: string) => Promise<void>;
      send: (deviceId: string, operationId: string, packet: unknown) => boolean;
      close: (deviceId: string) => void;
      enqueue: (operationId: string, originDeviceId: string, packet: unknown, targets: string[]) => Promise<unknown>;
      pending: (deviceId: string) => Promise<Array<{ id: string }>>;
      outbox: () => Promise<Array<{ id: string; targetDeviceIds: string[]; acknowledgedDeviceIds: string[] }>>;
      resetStores: () => Promise<unknown>;
      flush: () => Promise<number>;
      commitInbound: (operationId: string, failValidation?: boolean) => Promise<unknown>;
      inbox: (operationId: string) => Promise<unknown>;
      lifecycle: () => Promise<Array<{ key: string; value: unknown }>>;
      journals: () => Promise<unknown>;
    };
  }
}


test('inbound P2P commit stores records, lifecycle history and inbox marker atomically', async ({ page }) => {
  test.setTimeout(60_000);
  await openDevice(page);
  await page.evaluate(() => window.p2pHarness.resetStores());
  await page.evaluate(() => window.p2pHarness.commitInbound('atomic-inbound-success'));
  await expect.poll(() => page.evaluate(() => window.p2pHarness.journals())).toEqual([
    { id: 'inbound-journal', marker: 'atomic-inbound-success' },
  ]);
  expect(await page.evaluate(() => window.p2pHarness.inbox('atomic-inbound-success'))).toMatchObject({
    originDeviceId: 'peer-device',
  });
  expect(await page.evaluate(() => window.p2pHarness.lifecycle())).toEqual([
    expect.objectContaining({ key: 'meshLifecycle:peer-device:atomic-inbound-success:delete' }),
  ]);

  await page.evaluate(() => window.p2pHarness.resetStores());
  await page.evaluate(() => window.p2pHarness.commitInbound('atomic-inbound-failure', true).catch(() => undefined));
  expect(await page.evaluate(() => window.p2pHarness.journals())).toBeUndefined();
  expect(await page.evaluate(() => window.p2pHarness.inbox('atomic-inbound-failure'))).toBeUndefined();
  expect(await page.evaluate(() => window.p2pHarness.lifecycle())).toEqual([]);
});


test('P2P sender receives no ACK until the receiver durably commits the inbound operation', async ({ browser }) => {
  test.setTimeout(60_000);
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [sender, receiver] = await Promise.all(contexts.map((context) => context.newPage()));
  const operationId = 'ack-after-durable-inbound';
  const packet = (failCommit: boolean) => ({
    type: 'STATE_DELTA',
    fromDeviceId: 'peer-device',
    fromName: 'Peer Device',
    sentAt: new Date().toISOString(),
    storageKey: 'billion_hesab_journals_v2',
    payload: [{ id: 'inbound-journal', marker: operationId }],
    __failCommit: failCommit,
  });
  try {
    await Promise.all([openDevice(sender), openDevice(receiver)]);
    await receiver.evaluate(() => window.p2pHarness.resetStores());
    await pair(sender, receiver, 'peer-device', 'receiver-device');

    expect(await sender.evaluate(({ operationId, packet }) =>
      window.p2pHarness.send('receiver-device', operationId, packet), {
        operationId, packet: packet(true),
      })).toBe(true);
    await expect.poll(() => receiver.evaluate(() => window.p2pHarness.inboundCommitResults)).toEqual([
      { operationId, committed: false },
    ]);
    expect(await sender.evaluate(() => window.p2pHarness.acknowledgements)).toEqual([]);
    expect(await receiver.evaluate(() => window.p2pHarness.journals())).toBeUndefined();
    expect(await receiver.evaluate((id) => window.p2pHarness.inbox(id), operationId)).toBeUndefined();
    expect(await receiver.evaluate(() => window.p2pHarness.lifecycle())).toEqual([]);

    expect(await sender.evaluate(({ operationId, packet }) =>
      window.p2pHarness.send('receiver-device', operationId, packet), {
        operationId, packet: packet(false),
      })).toBe(true);
    await expect.poll(() => receiver.evaluate(() => window.p2pHarness.inboundCommitResults)).toEqual([
      { operationId, committed: false },
      { operationId, committed: true },
    ]);
    await expect.poll(() => sender.evaluate(() => window.p2pHarness.acknowledgements)).toEqual([
      { operationId, fromDeviceId: 'receiver-device' },
    ]);
    expect(await receiver.evaluate(() => window.p2pHarness.journals())).toEqual([
      { id: 'inbound-journal', marker: operationId },
    ]);
    expect(await receiver.evaluate((id) => window.p2pHarness.inbox(id), operationId)).toMatchObject({
      originDeviceId: 'peer-device',
    });
    expect(await receiver.evaluate(() => window.p2pHarness.lifecycle())).toEqual([
      expect.objectContaining({ key: `meshLifecycle:peer-device:${operationId}:delete` }),
    ]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
