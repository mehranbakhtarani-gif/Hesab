import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DEFAULT_INVOICE_SETTINGS } from '../../src/data/accountingData';

type Device = { context: BrowserContext; page: Page; id: string; name: string };

const TOKEN = 'playwright-two-device-shared-token';
const JOURNALS_KEY = 'billion_hesab_journals_v2';

async function openDevice(browser: Browser, name: string, seedEmptyJournals = true): Promise<Device> {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (seedEmptyJournals) {
    await page.addInitScript((journalsKey) => {
      if (localStorage.getItem(journalsKey) === null) {
        localStorage.setItem(journalsKey, '[]');
      }
    }, JOURNALS_KEY);
  }
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
  await page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
  const id = await page.evaluate(async () => (window as any).__hesabP2pTest.ensureIdentity().then((identity: { deviceId: string }) => identity.deviceId));
  return { context, page, id, name };
}

async function connectDevices(a: Device, b: Device) {
  const credentialsA = { localDeviceId: a.id, localDeviceName: a.name, remoteDeviceId: b.id, sharedToken: TOKEN };
  const credentialsB = { localDeviceId: b.id, localDeviceName: b.name, remoteDeviceId: a.id, sharedToken: TOKEN };
  const offer = await a.page.evaluate((credentials) => (window as any).__hesabP2pTest.createOffer(credentials), credentialsA);
  const answer = await b.page.evaluate(({ offer, credentials }) =>
    (window as any).__hesabP2pTest.acceptOffer(offer, credentials), { offer, credentials: credentialsB });
  await a.page.evaluate(({ answer, localId }) =>
    (window as any).__hesabP2pTest.acceptAnswer(answer, localId), { answer, localId: a.id });
  await expect.poll(async () => a.page.evaluate((remoteId) =>
    (window as any).__hesabP2pTest.connectedPeers().includes(remoteId), b.id),
  { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
  await expect.poll(async () => b.page.evaluate((remoteId) =>
    (window as any).__hesabP2pTest.connectedPeers().includes(remoteId), a.id),
  { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
}

async function pairDevices(browser: Browser, seedEmptyJournals = true) {
  const a = await openDevice(browser, 'device-a', seedEmptyJournals);
  const b = await openDevice(browser, 'device-b', seedEmptyJournals);
  const pair = async (device: Device, remote: Device) => device.page.evaluate(
    ({ remoteId, remoteName, token }) => (window as any).__hesabP2pTest.pairWith(remoteId, remoteName, token),
    { remoteId: remote.id, remoteName: remote.name, token: TOKEN },
  );
  await Promise.all([pair(a, b), pair(b, a)]);
  await connectDevices(a, b);
  return { a, b };
}

async function closeDevices(devices: Device[]) {
  await Promise.all(devices.map(async (device, index) => {
    const remote = devices[1 - index];
    await device.page.evaluate((remoteId) => (window as any).__hesabP2pTest?.closePeer(remoteId), remote.id).catch(() => undefined);
    await device.context.close();
  }));
}

test('two isolated browser contexts establish an authenticated direct WebRTC data channel', async ({ browser }) => {
  test.setTimeout(120_000);
  const { a, b } = await pairDevices(browser);
  try {
    const connected = await Promise.all([
      a.page.evaluate(() => (window as any).__hesabP2pTest.connectedPeers()),
      b.page.evaluate(() => (window as any).__hesabP2pTest.connectedPeers()),
    ]);
    expect(connected[0]).toContain(b.id);
    expect(connected[1]).toContain(a.id);
  } finally {
    await closeDevices([a, b]);
  }
});

test('sender outbox is ACKed only after receiver business record and inbox are durable', async ({ browser }) => {
  test.setTimeout(150_000);
  const { a, b } = await pairDevices(browser);
  try {
    // Hold the receiver callback after both IndexedDB commits but before it
    // returns true to the transport. The sender must still show pending delivery.
    await b.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });

    const operationId = 'e2e-two-device-durable-operation-001';
    const journal = {
      id: 'e2e-two-device-journal',
      docNumber: 'E2E-P2P-001',
      date: '2026-12-23',
      description: 'committed by remote WebRTC peer',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 725,
      credit: 0,
      status: 'قطعی',
    };
    const queuedId = await a.page.evaluate(({ operationId, journal, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket({
        type: 'STATE_DELTA',
        fromName: 'device-a',
        storageKey: 'billion_hesab_journals_v2',
        payload: [journal],
        sentAt: new Date().toISOString(),
      }, operationId, [targetId]), { operationId, journal, targetId: b.id });
    expect(queuedId).toBe(operationId);

    await expect.poll(async () => b.page.evaluate(async (id) => {
      const api = (window as any).__hesabP2pTest;
      const [received, record] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return { received, hasJournal: JSON.stringify(record).includes('e2e-two-device-journal') };
    }, operationId), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toEqual({
      received: true,
      hasJournal: true,
    });

    const originBinding = await b.page.evaluate(async ({ id, originId, spoofedId }) => {
      const api = (window as any).__hesabP2pTest;
      const sameOriginAccepted = await api.hasReceivedFrom(id, originId);
      let crossOriginRejected = false;
      try {
        await api.hasReceivedFrom(id, spoofedId);
      } catch {
        crossOriginRejected = true;
      }
      return { sameOriginAccepted, crossOriginRejected };
    }, { id: operationId, originId: a.id, spoofedId: 'unauthorized-device' });
    expect(originBinding).toEqual({ sameOriginAccepted: true, crossOriginRejected: true });

    const pendingBeforeAck = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(pendingBeforeAck).toHaveLength(1);
    expect(pendingBeforeAck[0].id).toBe(operationId);
    expect(pendingBeforeAck[0].acknowledgedDeviceIds).not.toContain(b.id);

    // Releasing the listener permits its true result to reach the transport,
    // which is the first point at which OPERATION_ACK may be sent.
    await b.page.evaluate(() => (window as any).__releaseP2pAck?.());
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    const finalRecord = await b.page.evaluate(() => (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect(JSON.stringify(finalRecord)).toContain('e2e-two-device-journal');
    expect(await b.page.evaluate((id) => (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
  } finally {
    await closeDevices([a, b]);
  }
});

test('retransmitted operation is ACKed again without applying its business mutation twice', async ({ browser }) => {
  test.setTimeout(150_000);
  const { a, b } = await pairDevices(browser);
  try {
    const operationId = 'e2e-two-device-idempotent-retry-001';
    const journal = {
      id: 'e2e-two-device-idempotent-journal',
      docNumber: 'E2E-P2P-IDEMPOTENT',
      date: '2026-12-23',
      description: 'must be applied exactly once',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 910,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    await expect.poll(async () => b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount()),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(1);

    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.appliedOperationCount())).toBe(1);
    const before = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((before as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);

    // Send the exact same immutable operation a second time over the real data channel.
    const sent = await a.page.evaluate(({ targetId, operationId, packet }) =>
      (window as any).__hesabP2pTest.sendOperation(targetId, operationId, packet),
    { targetId: b.id, operationId, packet });
    expect(sent).toBe(true);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount()),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(2);

    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.appliedOperationCount())).toBe(1);
    const after = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((after as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
  } finally {
    await closeDevices([a, b]);
  }
});

test('offline paired peer retains its durable outbox entry and catches up after reconnect', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.connectedPeers().length),
    { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => b.page.evaluate(() =>
      (window as any).__hesabP2pTest.connectedPeers().length),
    { timeout: 10_000 }).toBe(0);

    const operationId = 'e2e-two-device-offline-catchup-001';
    const journal = {
      id: 'e2e-two-device-offline-journal',
      docNumber: 'E2E-P2P-OFFLINE',
      date: '2026-12-23',
      description: 'queued while peer is disconnected',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 1250,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    const offlinePending = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(offlinePending).toHaveLength(1);
    expect(offlinePending[0].id).toBe(operationId);
    expect(offlinePending[0].acknowledgedDeviceIds).not.toContain(b.id);
    expect(offlinePending[0].attemptsByDevice[b.id] ?? 0).toBe(0);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(false);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).some((row) => row.id === recordId);
    }, { id: operationId, recordId: journal.id }),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});



test('transient WebRTC send failure retains durable outbox and retries after backoff', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.connectedPeers().length), { timeout: 10_000 }).toBe(0);

    const operationId = 'e2e-two-device-transient-send-failure-001';
    const journal = {
      id: 'e2e-two-device-transient-send-journal',
      docNumber: 'E2E-P2P-TRANSIENT-FAILURE',
      date: '2026-12-23',
      description: 'delivery retries after a transient local send failure',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 1430,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    const offline = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(offline).toHaveLength(1);
    expect(offline[0].attemptsByDevice[b.id] ?? 0).toBe(0);

    // Fail exactly the first OPERATION send at the RTCDataChannel boundary.
    // AUTH/AUTH_ACK traffic and subsequent retransmissions remain untouched.
    await a.page.evaluate(() => {
      const prototype = RTCDataChannel.prototype;
      const originalSend = prototype.send;
      let failed = false;
      prototype.send = function (data: string | Blob | ArrayBuffer | ArrayBufferView) {
        if (!failed && typeof data === 'string') {
          try {
            if (JSON.parse(data).kind === 'OPERATION') {
              failed = true;
              (window as any).__p2pTransientSendFailed = true;
              throw new Error('simulated transient RTCDataChannel send failure');
            }
          } catch (error) {
            if (failed) throw error;
          }
        }
        return originalSend.call(this, data);
      };
      (window as any).__restoreP2pTransientSend = () => { prototype.send = originalSend; };
    });

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => a.page.evaluate(async (peerId) => {
      const api = (window as any).__hesabP2pTest;
      const [rows, failed] = await Promise.all([
        api.pendingFor(peerId),
        Promise.resolve((window as any).__p2pTransientSendFailed === true),
      ]);
      return { attempts: rows[0]?.attemptsByDevice[peerId] ?? 0, failed };
    }, b.id), { timeout: 15_000, intervals: [100, 250, 500, 1000] }).toEqual({ attempts: 1, failed: true });

    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(false);
    const retained = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(retained).toHaveLength(1);
    expect(retained[0].acknowledgedDeviceIds).not.toContain(b.id);

    await a.page.evaluate(() => (window as any).__restoreP2pTransientSend?.());

    // The app's periodic outbox worker retries after the persisted 4s first-attempt
    // backoff. The receiver must durably apply and ACK the exact same operation.
    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([
        api.hasReceived(id),
        api.readLocalRecord('journals'),
      ]);
      return received && (records as any[]).some((row) => row.id === recordId);
    }, { id: operationId, recordId: journal.id }),
    { timeout: 20_000, intervals: [250, 500, 1000] }).toBe(true);

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 20_000, intervals: [250, 500, 1000] }).toBe(0);

    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.appliedOperationCount())).toBe(1);
    const finalRecord = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((finalRecord as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
  } finally {
    await a.page.evaluate(() => (window as any).__restoreP2pTransientSend?.()).catch(() => undefined);
    await closeDevices([a, b]);
  }
});

test('lost ACK keeps sender outbox durable and retries after reconnect without reapplying receiver commit', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await b.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });

    const operationId = 'e2e-two-device-lost-ack-retry-001';
    const journal = {
      id: 'e2e-two-device-lost-ack-journal',
      docNumber: 'E2E-P2P-LOST-ACK',
      date: '2026-12-23',
      description: 'receiver commits before connection drops',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 1875,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).some((row) => row.id === recordId);
    }, { id: operationId, recordId: journal.id }),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    const beforeDrop = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(beforeDrop).toHaveLength(1);
    expect(beforeDrop[0].attemptsByDevice[b.id]).toBe(1);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(0);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.appliedOperationCount())).toBe(1);

    // Drop the transport while the receiver is paused after durable business+inbox commit.
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await b.page.evaluate(() => (window as any).__releaseP2pAck?.());

    await expect.poll(async () => a.page.evaluate(async (peerId) => {
      const rows = await (window as any).__hesabP2pTest.pendingFor(peerId);
      return rows.length === 1 && rows[0].acknowledgedDeviceIds.includes(peerId) === false;
    }, b.id), { timeout: 10_000 }).toBe(true);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(0);

    // Reconnect the same enrolled devices. The retry worker replays the immutable
    // outbox row; the receiver sees its durable inbox marker and ACKs without reapplying.
    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(1);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.appliedOperationCount())).toBe(1);
    const finalRecord = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((finalRecord as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
  } finally {
    await closeDevices([a, b]);
  }
});



test('two-device reload preserves sender outbox and receiver inbox across interrupted delivery', async ({ browser }) => {
  test.setTimeout(240_000);
  const { a, b } = await pairDevices(browser);
  try {
    // Queue while both peers are disconnected so the sender's pending operation
    // must survive a full page reload before the receiver has seen it.
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const operationId = 'e2e-two-device-reload-outbox-inbox-001';
    const journal = {
      id: 'e2e-two-device-reload-journal',
      docNumber: 'E2E-P2P-RELOAD',
      date: '2026-12-23',
      description: 'must survive sender and receiver reloads',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 2460,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    // Reload both isolated devices while the operation exists only in durable Outbox.
    await Promise.all([a.page.reload(), b.page.reload()]);
    await Promise.all([a, b].map((device) =>
      device.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 })));
    const [identityA, identityB] = await Promise.all([
      a.page.evaluate(() => (window as any).__hesabP2pTest.ensureIdentity()),
      b.page.evaluate(() => (window as any).__hesabP2pTest.ensureIdentity()),
    ]);
    expect(identityA.deviceId).toBe(a.id);
    expect(identityB.deviceId).toBe(b.id);

    const restoredOutbox = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(restoredOutbox).toHaveLength(1);
    expect(restoredOutbox[0].id).toBe(operationId);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(false);

    // Reconnect and hold the ACK after the receiver has committed its business
    // record and Inbox marker. This creates a real crash/reload window.
    await b.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });
    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).filter((row) => row.id === recordId).length === 1;
    }, { id: operationId, recordId: journal.id }),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    expect(await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId).then((rows: any[]) => rows.length), b.id)).toBe(1);
    expect(await a.page.evaluate(() => (window as any).__hesabP2pTest.ackCount())).toBe(0);

    // Simulate receiver process termination after durable Inbox+business commit,
    // before ACK. The new page instance must recover the Inbox marker from IndexedDB.
    await b.page.reload();
    await b.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    expect((await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.ensureIdentity())).deviceId).toBe(b.id);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
    const recoveredRecord = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((recoveredRecord as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);

    // Tear down the stale channel, reconnect, and replay the same immutable
    // Outbox operation. The durable Inbox marker must cause ACK without reapply.
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    expect(await a.page.evaluate(() => (window as any).__hesabP2pTest.ackCount())).toBe(1);
    expect(await b.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
    const finalRecord = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((finalRecord as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
  } finally {
    await closeDevices([a, b]);
  }
});

test('two-device conflict resolution commits the chosen canonical snapshot before ACK', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    const originSnapshot = [{
      id: 'e2e-conflict-resolution-journal',
      docNumber: 'E2E-P2P-RESOLVE',
      date: '2026-12-23',
      description: 'origin snapshot before resolution',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 120,
      credit: 0,
      status: 'قطعی',
    }];
    const resolverSnapshot = [{ ...originSnapshot[0], debit: 100, description: 'resolver selected snapshot' }];
    await a.page.evaluate((payload) =>
      (window as any).__hesabP2pTest.commitLocalRecord('journals', payload), originSnapshot);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'))).toEqual(originSnapshot);

    await a.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });

    const conflictId = 'p2p-operation-e2e-original-conflict-operation';
    const operationId = `p2p-conflict-resolution-${encodeURIComponent(conflictId)}`;
    const packet = {
      type: 'CONFLICT_RESOLUTION',
      fromDeviceId: b.id,
      fromName: 'device-b',
      targetDeviceId: a.id,
      conflictId,
      resolutionOperationId: operationId,
      originalOperationId: 'e2e-original-conflict-operation',
      originalOriginDeviceId: a.id,
      storageKey: 'billion_hesab_journals_v2',
      originSnapshot,
      resolverSnapshot,
      choice: 'local',
      chosenPayload: resolverSnapshot,
      sentAt: new Date().toISOString(),
    };
    expect(await a.page.evaluate(({ packet, senderId, operationId }) =>
      (window as any).__hesabP2pTest.validateConflictPacket(packet, senderId, operationId),
    { packet, senderId: b.id, operationId })).toBe(true);
    await b.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: a.id });

    await expect.poll(async () => a.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).some((row) =>
        row.id === recordId && row.debit === 100 && row.description === 'resolver selected snapshot');
    }, { id: operationId, recordId: originSnapshot[0].id }),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    const pendingBeforeAck = await b.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), a.id);
    expect(pendingBeforeAck).toHaveLength(1);
    expect(pendingBeforeAck[0].id).toBe(operationId);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(0);

    await a.page.evaluate(() => (window as any).__releaseP2pAck?.());
    await expect.poll(async () => b.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, a.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(1);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'))).toEqual(resolverSnapshot);
    expect(await a.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
  } finally {
    await closeDevices([a, b]);
  }
});

test('two-device stale conflict resolution is durably captured without overwriting the origin record', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    const originSnapshot = [{
      id: 'e2e-stale-conflict-journal',
      docNumber: 'E2E-P2P-STALE',
      date: '2026-12-23',
      description: 'original source snapshot',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 120,
      credit: 0,
      status: 'قطعی',
    }];
    const changedAtOrigin = [{ ...originSnapshot[0], debit: 135, description: 'newer origin edit' }];
    const resolverSnapshot = [{ ...originSnapshot[0], debit: 100, description: 'older resolver choice' }];
    await a.page.evaluate((payload) =>
      (window as any).__hesabP2pTest.commitLocalRecord('journals', payload), changedAtOrigin);

    await a.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });

    const conflictId = 'p2p-operation-e2e-stale-origin-operation';
    const operationId = `p2p-conflict-resolution-${encodeURIComponent(conflictId)}`;
    const packet = {
      type: 'CONFLICT_RESOLUTION',
      fromDeviceId: b.id,
      fromName: 'device-b',
      targetDeviceId: a.id,
      conflictId,
      resolutionOperationId: operationId,
      originalOperationId: 'e2e-stale-origin-operation',
      originalOriginDeviceId: a.id,
      storageKey: 'billion_hesab_journals_v2',
      originSnapshot,
      resolverSnapshot,
      choice: 'local',
      chosenPayload: resolverSnapshot,
      sentAt: new Date().toISOString(),
    };
    expect(await a.page.evaluate(({ packet, senderId, operationId }) =>
      (window as any).__hesabP2pTest.validateConflictPacket(packet, senderId, operationId),
    { packet, senderId: b.id, operationId })).toBe(true);
    await b.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: a.id });

    const durableConflictId = `p2p-operation-${operationId}`;
    await expect.poll(async () => a.page.evaluate(async ({ id, conflictId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, conflicts] = await Promise.all([api.hasReceived(id), api.listConflicts()]);
      return received && conflicts.some((conflict: any) =>
        conflict.id === conflictId && conflict.status === 'open' &&
        JSON.stringify(conflict.localPayload).includes('"debit":135') &&
        JSON.stringify(conflict.remotePayload).includes('"debit":100'));
    }, { id: operationId, conflictId: durableConflictId }),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'))).toEqual(changedAtOrigin);
    const pendingBeforeAck = await b.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), a.id);
    expect(pendingBeforeAck).toHaveLength(1);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(0);

    await a.page.evaluate(() => (window as any).__releaseP2pAck?.());
    await expect.poll(async () => b.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, a.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    expect(await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.ackCount())).toBe(1);
    expect(await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'))).toEqual(changedAtOrigin);
    expect(await a.page.evaluate((id) =>
      (window as any).__hesabP2pTest.hasReceived(id), operationId)).toBe(true);
  } finally {
    await closeDevices([a, b]);
  }
});


test('conflict resolution saga recovers after reload at intent, commit, and durable publication stages', async ({ browser }) => {
  test.setTimeout(240_000);
  // This scenario seeds canonical IndexedDB records directly; do not inject a
  // synthetic empty legacy mirror that would create a false startup conflict.
  const { a, b } = await pairDevices(browser, false);
  try {
    const stages = ['intent', 'committed', 'published'] as const;
    for (const stage of stages) {
      const conflictId = `e2e-saga-restart-${stage}`;
      const original = await a.page.evaluate(async () =>
        (await (window as any).__hesabP2pTest.readLocalRecord('journals')) ?? []);
      expect(Array.isArray(original)).toBe(true);
      const chosen = [...original, {
        id: `e2e-saga-journal-${stage}`,
        docNumber: `E2E-SAGA-${stage.toUpperCase()}`,
        date: '2026-12-23',
        description: `selected payload recovered from ${stage}`,
        accountCode: '1001',
        accountName: 'صندوق',
        debit: 115,
        credit: 0,
        status: 'قطعی',
      }];
      const resolutionOperationId = await a.page.evaluate(
        ({ conflictId, originDeviceId, original, chosen, stage }) =>
          (window as any).__hesabP2pTest.seedConflictSagaStage({
            conflictId,
            originDeviceId,
            recordKey: 'journals',
            localPayload: chosen,
            remotePayload: original,
            choice: 'local',
            stage,
          }),
        { conflictId, originDeviceId: b.id, original, chosen, stage },
      );
      expect(resolutionOperationId).toBe(`p2p-conflict-resolution-${encodeURIComponent(conflictId)}`);

      // Terminate the resolver page at the selected durable boundary.
      await a.page.reload();
      await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });

      await expect.poll(async () => a.page.evaluate(async (id) => {
        const conflicts = await (window as any).__hesabP2pTest.listConflicts();
        return conflicts.find((item: any) => item.id === id)?.status ?? null;
      }, conflictId), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe('resolved');

      const recovered = await a.page.evaluate(() =>
        (window as any).__hesabP2pTest.readLocalRecord('journals'));
      expect(recovered).toEqual(chosen);

      const pending = await a.page.evaluate((peerId) =>
        (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
      expect(pending.filter((item: any) => item.id === resolutionOperationId)).toHaveLength(1);
      expect(pending.filter((item: any) => item.packet?.type === 'CONFLICT_RESOLUTION' &&
        item.packet?.conflictId === conflictId)).toHaveLength(1);
    }
  } finally {
    await closeDevices([a, b]);
  }
});


async function readLocalPeerPublicationState(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('hesab-local-first-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = db.transaction(['records', 'peerPublications'], 'readonly');
      const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const [records, intents] = await Promise.all([
        read(transaction.objectStore('records').getAll()),
        read(transaction.objectStore('peerPublications').getAll()),
      ]);
      return { records, intents };
    } finally {
      db.close();
    }
  });
}

test('business commit and P2P publication intent survive reload before peer-journal handoff', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.connectedPeers().length), { timeout: 10_000 }).toBe(0);

    const operationId = 'e2e-transactional-peer-publication-001';
    const journal = {
      id: 'e2e-transactional-peer-publication-journal',
      docNumber: 'E2E-P2P-ATOMIC-INTENT',
      date: '2026-12-24',
      description: 'business record and publication intent commit together',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 1700,
      credit: 0,
      status: 'قطعی',
    };
    await a.page.evaluate(({ storageKey, payload, operationId }) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(storageKey, payload, operationId),
    { storageKey: JOURNALS_KEY, payload: [journal], operationId });

    const committed = await readLocalPeerPublicationState(a.page);
    const canonical = committed.records.find((row: { key: string }) => row.key === 'journals');
    expect(canonical.data).toContainEqual(expect.objectContaining({ id: journal.id }));
    expect(committed.intents).toContainEqual(expect.objectContaining({ id: operationId }));

    // Simulate process death after the canonical transaction but before the
    // normal peer-journal handoff. Startup recovery must complete that handoff.
    await a.page.reload();
    // The browser context retains its authenticated local session across reload.
    // Wait for app readiness directly; the dashboard contains headings with the
    // word "حساب", so a broad heading locator is ambiguous and a second offline
    // login click would be incorrect after session restoration.
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    await expect.poll(async () => {
      const state = await readLocalPeerPublicationState(a.page);
      const pending = await a.page.evaluate((peerId) =>
        (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
      return { intents: state.intents.length, pending: pending.some((row: { id: string }) => row.id === operationId) };
    }, { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toEqual({ intents: 0, pending: true });

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async (journalId) => {
      const records = await (window as any).__hesabP2pTest.readLocalRecord('journals');
      return (records as any[]).some((row) => row.id === journalId);
    }, journal.id), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('multi-record accounting batch recovers every P2P publication intent after sender reload', async ({ browser }) => {
  test.setTimeout(240_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const journal = {
      id: 'e2e-invoice-batch-journal',
      docNumber: 'E2E-INVOICE-BATCH',
      date: '2026-12-24',
      description: 'atomic invoice batch journal',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 500,
      credit: 0,
      status: 'قطعی',
    };
    const invoice = {
      id: 'e2e-invoice-batch-invoice',
      invoiceNumber: 'E2E-INVOICE-BATCH',
      invoiceType: 'sale',
      partyName: 'P2P batch customer',
      warehouse: 'main',
      date: '2026-12-24',
      dueDate: '2026-12-24',
      subtotal: 500,
      discountAmount: 0,
      vatAmount: 0,
      amount: 500,
      paidAmount: 0,
      creditAmount: 500,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'issued',
      paymentTerms: 'cash',
      items: [],
    };
    const inventory = {
      id: 'e2e-invoice-batch-item',
      sku: 'E2E-BATCH-SKU',
      name: 'P2P batch item',
      category: 'test',
      warehouse: 'main',
      unit: 'عدد',
      qtyOnHand: 9,
      reorderPoint: 1,
      fifoUnitCost: 50,
      totalValue: 450,
      lastBatchDate: '2026-12-24',
      lotNumber: 'E2E-BATCH-LOT',
      cartonCount: 1,
    };
    await a.page.evaluate(({ journal, invoice, inventory }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_journals_v2: [journal],
        billion_hesab_invoices_v2: [invoice],
        billion_hesab_inventory_v2: [inventory],
      }, [
        { storageKey: 'billion_hesab_journals_v2', payload: [journal], operationId: 'e2e-invoice-batch-journal-op' },
        { storageKey: 'billion_hesab_invoices_v2', payload: [invoice], operationId: 'e2e-invoice-batch-invoice-op' },
        { storageKey: 'billion_hesab_inventory_v2', payload: [inventory], operationId: 'e2e-invoice-batch-inventory-op' },
      ]);
    }, { journal, invoice, inventory });

    // Simulate a crash after the canonical batch + all intents commit, before
    // any intent has been handed to the per-peer operation journal.
    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-invoice-batch-inventory-op',
      'e2e-invoice-batch-invoice-op',
      'e2e-invoice-batch-journal-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [journals, invoices, inventory] = await Promise.all([
        api.readLocalRecord('journals'),
        api.readLocalRecord('invoices'),
        api.readLocalRecord('inventory'),
      ]);
      return {
        journal: (journals as any[]).some((row) => row.id === 'e2e-invoice-batch-journal'),
        invoice: (invoices as any[]).some((row) => row.id === 'e2e-invoice-batch-invoice'),
        inventory: (inventory as any[]).some((row) => row.id === 'e2e-invoice-batch-item'),
      };
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual({
      journal: true, invoice: true, inventory: true,
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});



test('purchase order publication intent survives sender reload and reaches the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const order = {
      id: 'e2e-purchase-order-p2p-001',
      orderNumber: 'PO-P2P-001',
      supplierPartyId: 'supplier-p2p-001',
      supplierName: 'P2P test supplier',
      status: 'draft',
      createdAt: '2026-12-24T12:00:00.000Z',
      notes: 'durable purchase order publication test',
      estimatedTotal: 375,
      lines: [{
        inventoryItemId: 'item-p2p-001',
        quantity: 3,
        estimatedUnitCost: 125,
        receivedQuantity: 0,
      }],
    };
    await a.page.evaluate((value) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(
        'billion_hesab_purchase_orders_v1',
        [value],
        'e2e-purchase-order-create-op',
      ), order);

    // Crash/reload after the canonical local commit and publication intent,
    // before the per-peer operation journal has been populated.
    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toContain('e2e-purchase-order-create-op');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('purchaseOrders');
      return (rows as any[]).some((row) => row.id === 'e2e-purchase-order-p2p-001');
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('cheque publication intent survives reload and is durably applied by the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const cheque = {
      id: 'e2e-cheque-p2p-001',
      chequeNumber: 'CH-P2P-001',
      party: 'P2P test customer',
      bank: 'بانک آزمایشی',
      dueDate: '2027-01-15',
      amount: 250000,
      type: 'دریافتنی',
      status: 'در جریان',
    };
    await a.page.evaluate((value) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(
        'billion_hesab_cheques_v2',
        [value],
        'e2e-cheque-create-op',
      ), cheque);

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toContain('e2e-cheque-create-op');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('cheques');
      return (rows as any[]).some((row) => row.id === 'e2e-cheque-p2p-001');
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('party publication intent survives reload and is durably applied by the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const party = {
      id: 'e2e-party-p2p-001',
      code: 'PTY-P2P-001',
      name: 'P2P test supplier',
      partyType: 'supplier',
      nationalId: '',
      economicCode: '',
      phone: '',
      email: '',
      city: '',
      priceTier: 'standard',
      address: '',
      creditLimit: 0,
      discountPct: 0,
      openingBalance: 0,
      status: 'فعال',
    };
    await a.page.evaluate((value) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(
        'billion_hesab_parties_v2',
        [value],
        'e2e-party-create-op',
      ), party);

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toContain('e2e-party-create-op');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('parties');
      return (rows as any[]).some((row) => row.id === 'e2e-party-p2p-001');
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('currency rate publication intent survives reload and reaches the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const currency = {
      code: 'XTS',
      title: 'یورو',
      rateToIrr: 720000,
      changePct: 0,
      updatedAt: '2026-12-24',
    };
    await a.page.evaluate((value) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(
        'billion_hesab_currencies_v2',
        [value],
        'e2e-currency-rate-op',
      ), currency);

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toContain('e2e-currency-rate-op');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('currencies');
      return (rows as any[]).some((row) => row.code === 'XTS' && row.rateToIrr === 720000);
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('chart-of-accounts publication intent survives reload and reaches the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const account = {
      code: 'E2E-P2P-ACC-001',
      title: 'حساب آزمایشی P2P',
      level: 'کل',
      group: 'دارایی',
      normalSide: 'بد',
    };
    await a.page.evaluate((value) =>
      (window as any).__hesabP2pTest.commitWithPeerIntent(
        'billion_hesab_accounts_v2',
        [value],
        'e2e-account-create-op',
      ), account);

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toContain('e2e-account-create-op');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('accounts');
      return (rows as any[]).some((row) => row.code === 'E2E-P2P-ACC-001');
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('dye lot, installment and journal records publish as one durable multi-domain recovery batch', async ({ browser }) => {
  test.setTimeout(210_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const journal = {
      id: 'e2e-enterprise-batch-journal',
      docNumber: 'E2E-ENTERPRISE-BATCH',
      date: '2026-12-24',
      description: 'enterprise batch posting',
      accountCode: '1001',
      accountName: 'cash',
      debit: 1000,
      credit: 0,
      status: 'قطعی',
    };
    const dyeLot = {
      id: 'e2e-dye-lot-001',
      lotCode: 'DYE-P2P-001',
      shadeName: 'navy',
      shadeHex: '#112233',
      productName: 'test fabric',
      dyeHouse: 'P2P dye house',
      weightKg: 20,
      cartonCount: 2,
      qualityStatus: 'تایید QC',
    };
    const installment = {
      id: 'e2e-installment-001',
      contractNumber: 'INS-P2P-001',
      customerName: 'P2P installment customer',
      totalAmountIrr: 12000,
      downPaymentIrr: 2000,
      installmentsCount: 5,
      paidCount: 0,
      monthlyAmountIrr: 2000,
      nextDueDate: '2027-01-24',
    };
    await a.page.evaluate(({ journal, dyeLot, installment }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_journals_v2: [journal],
        billion_hesab_dyelots_v2: [dyeLot],
        billion_hesab_installments_v2: [installment],
      }, [
        { storageKey: 'billion_hesab_journals_v2', payload: [journal], operationId: 'e2e-enterprise-journal-op' },
        { storageKey: 'billion_hesab_dyelots_v2', payload: [dyeLot], operationId: 'e2e-enterprise-dye-op' },
        { storageKey: 'billion_hesab_installments_v2', payload: [installment], operationId: 'e2e-enterprise-installment-op' },
      ]);
    }, { journal, dyeLot, installment });

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-enterprise-dye-op',
      'e2e-enterprise-installment-op',
      'e2e-enterprise-journal-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [journals, dyeLots, installments] = await Promise.all([
        api.readLocalRecord('journals'),
        api.readLocalRecord('dyeLots'),
        api.readLocalRecord('installments'),
      ]);
      return {
        journal: (journals as any[]).some((row) => row.id === 'e2e-enterprise-batch-journal'),
        dyeLot: (dyeLots as any[]).some((row) => row.id === 'e2e-dye-lot-001'),
        installment: (installments as any[]).some((row) => row.id === 'e2e-installment-001'),
      };
    }), { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toEqual({
      journal: true, dyeLot: true, installment: true,
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('warehouse slip, BOM formula and subcontract records recover and sync with their linked journal', async ({ browser }) => {
  test.setTimeout(210_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const journal = {
      id: 'e2e-ops-batch-journal',
      docNumber: 'E2E-OPS-BATCH',
      date: '2026-12-24',
      description: 'subcontract fee and operations journal',
      accountCode: '1001',
      accountName: 'cash',
      debit: 500,
      credit: 0,
      status: 'قطعی',
    };
    const slip = {
      id: 'e2e-warehouse-slip-001',
      slipNumber: 'SLIP-P2P-001',
      date: '2026-12-24',
      slipType: 'حواله خروج',
      partyName: 'P2P customer',
      warehouse: 'main',
      totalWeightKg: 20,
      driverName: 'Test driver',
      status: 'صادر شده',
      linkedSku: 'E2E-SKU',
      linkedQty: 2,
      fifoDeducted: true,
    };
    const bom = {
      id: 'e2e-bom-001',
      outputSku: 'E2E-OUT',
      outputName: 'P2P fabric',
      batchSizeKg: 100,
      wastePct: 2,
      components: [{ sku: 'E2E-RAW', name: 'raw material', qtyPerBatch: 102 }],
    };
    const subcontract = {
      id: 'e2e-subcontract-001',
      orderNumber: 'SUB-P2P-001',
      contractorName: 'P2P contractor',
      processType: 'رنگرزی',
      inputWeightKg: 20,
      outputWeightKg: 19,
      wagePerKgIrr: 5000,
      dueDate: '2027-01-15',
      status: 'در حال تولید',
    };
    await a.page.evaluate(({ journal, slip, bom, subcontract }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_journals_v2: [journal],
        billion_hesab_slips_v2: [slip],
        billion_hesab_bom_v2: [bom],
        billion_hesab_subcontract_jobs_v2: [subcontract],
      }, [
        { storageKey: 'billion_hesab_journals_v2', payload: [journal], operationId: 'e2e-ops-journal-op' },
        { storageKey: 'billion_hesab_slips_v2', payload: [slip], operationId: 'e2e-ops-slip-op' },
        { storageKey: 'billion_hesab_bom_v2', payload: [bom], operationId: 'e2e-ops-bom-op' },
        { storageKey: 'billion_hesab_subcontract_jobs_v2', payload: [subcontract], operationId: 'e2e-ops-subcontract-op' },
      ]);
    }, { journal, slip, bom, subcontract });

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-ops-bom-op',
      'e2e-ops-journal-op',
      'e2e-ops-slip-op',
      'e2e-ops-subcontract-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [journals, slips, formulas, jobs] = await Promise.all([
        api.readLocalRecord('journals'),
        api.readLocalRecord('warehouseSlips'),
        api.readLocalRecord('bomFormulas'),
        api.readLocalRecord('subcontractJobs'),
      ]);
      return {
        journal: (journals as any[]).some((row) => row.id === 'e2e-ops-batch-journal'),
        slip: (slips as any[]).some((row) => row.id === 'e2e-warehouse-slip-001'),
        bom: (formulas as any[]).some((row) => row.id === 'e2e-bom-001'),
        subcontract: (jobs as any[]).some((row) => row.id === 'e2e-subcontract-001'),
      };
    }), { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toEqual({
      journal: true, slip: true, bom: true, subcontract: true,
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('employee, cost-center and customs dossier deltas are durably applied and ACKed by a peer', async ({ browser }) => {
  test.setTimeout(210_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const employee = {
      id: 'e2e-p2p-employee-001', personnelCode: 'E2E-EMP-001', fullName: 'P2P Employee',
      nationalId: '', department: 'finance', roleTitle: 'accountant',
      baseMonthlySalaryIrr: 1_000_000, housingAllowanceIrr: 0,
      groceryBonusIrr: 0, childrenCount: 0, active: true,
    };
    const costCenter = {
      id: 'e2e-p2p-cost-center-001', code: 'E2E-CC-001', name: 'P2P Operations',
      manager: '', monthlyBudgetIrr: 2_000_000, actualExpenseIrr: 0, status: 'فعال',
    };
    const dossier = {
      id: 'e2e-p2p-import-dossier-001', cotageNumber: 'E2E-COT-001',
      supplierName: 'P2P supplier', customsOffice: 'Bandar Abbas',
      goodsDescription: 'fabric', currencyCode: 'USD', foreignTotal: 100,
      customsDutyIrr: 10_000, etaDate: '2026-12-30', status: 'در مسیر دریایی',
    };
    await a.page.evaluate(({ employee, costCenter, dossier }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_employees_v2: [employee],
        billion_hesab_cost_centers_v2: [costCenter],
        billion_hesab_import_dossiers_v2: [dossier],
      }, [
        { storageKey: 'billion_hesab_employees_v2', payload: [employee], operationId: 'e2e-p2p-employee-op' },
        { storageKey: 'billion_hesab_cost_centers_v2', payload: [costCenter], operationId: 'e2e-p2p-cost-center-op' },
        { storageKey: 'billion_hesab_import_dossiers_v2', payload: [dossier], operationId: 'e2e-p2p-import-dossier-op' },
      ]);
    }, { employee, costCenter, dossier });

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-p2p-cost-center-op', 'e2e-p2p-employee-op', 'e2e-p2p-import-dossier-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [employees, costCenters, importDossiers] = await Promise.all([
        api.readLocalRecord('employees'),
        api.readLocalRecord('costCenters'),
        api.readLocalRecord('importDossiers'),
      ]);
      return {
        employee: (employees as any[]).some((row) => row.id === 'e2e-p2p-employee-001'),
        costCenter: (costCenters as any[]).some((row) => row.id === 'e2e-p2p-cost-center-001'),
        dossier: (importDossiers as any[]).some((row) => row.id === 'e2e-p2p-import-dossier-001'),
      };
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual({
      employee: true, costCenter: true, dossier: true,
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('financial supporting records and fiscal-year locks reach a paired device after reload', async ({ browser }) => {
  test.setTimeout(240_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const template = {
      id: 'e2e-p2p-voucher-template-001', label: 'P2P template',
      accountCode: '1000', accountName: 'Cash', voucherType: 'expense',
      costCenter: 'ops', description: 'P2P durable template', amount: 125_000,
    };
    const pettyCash = {
      id: 'e2e-p2p-petty-cash-001', title: 'P2P petty cash',
      custodianName: 'Test custodian', accountCode: '1000',
      ceilingIrr: 1_000_000, balanceIrr: 500_000, lastReplenished: '2026-12-24',
    };
    const recurring = {
      id: 'e2e-p2p-recurring-001', title: 'P2P recurring',
      dayOfMonth: 1, accountCode: '1000', accountName: 'Cash',
      amountIrr: 250_000, costCenter: 'ops', active: true,
    };
    const loan = {
      id: 'e2e-p2p-bank-loan-001', bankName: 'P2P Bank',
      contractNumber: 'E2E-LOAN-001', principalIrr: 10_000_000,
      interestRatePct: 18, totalInstallments: 12, paidInstallments: 2,
      monthlyInstallmentIrr: 950_000, nextDueDate: '2027-01-24',
    };
    const lockedYears = ['1404'];
    await a.page.evaluate(({ template, pettyCash, recurring, loan, lockedYears }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_voucher_tpls_v2: [template],
        billion_hesab_petty_cash_v2: [pettyCash],
        billion_hesab_recurring_v2: [recurring],
        billion_hesab_loans_v2: [loan],
        hesab_locked_fiscal_years: lockedYears,
      }, [
        { storageKey: 'billion_hesab_voucher_tpls_v2', payload: [template], operationId: 'e2e-p2p-template-op' },
        { storageKey: 'billion_hesab_petty_cash_v2', payload: [pettyCash], operationId: 'e2e-p2p-petty-cash-op' },
        { storageKey: 'billion_hesab_recurring_v2', payload: [recurring], operationId: 'e2e-p2p-recurring-op' },
        { storageKey: 'billion_hesab_loans_v2', payload: [loan], operationId: 'e2e-p2p-bank-loan-op' },
        { storageKey: 'hesab_locked_fiscal_years', payload: lockedYears, operationId: 'e2e-p2p-fiscal-lock-op' },
      ]);
    }, { template, pettyCash, recurring, loan, lockedYears });

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-p2p-bank-loan-op', 'e2e-p2p-fiscal-lock-op', 'e2e-p2p-petty-cash-op',
      'e2e-p2p-recurring-op', 'e2e-p2p-template-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [templates, pettyCash, recurring, loans, lockedYears] = await Promise.all([
        api.readLocalRecord('voucherTemplates'), api.readLocalRecord('pettyCash'),
        api.readLocalRecord('recurringVouchers'), api.readLocalRecord('bankLoans'),
        api.readLocalRecord('lockedFiscalYears'),
      ]);
      return {
        template: (templates as any[]).some((row) => row.id === 'e2e-p2p-voucher-template-001'),
        pettyCash: (pettyCash as any[]).some((row) => row.id === 'e2e-p2p-petty-cash-001'),
        recurring: (recurring as any[]).some((row) => row.id === 'e2e-p2p-recurring-001'),
        loan: (loans as any[]).some((row) => row.id === 'e2e-p2p-bank-loan-001'),
        fiscalLock: (lockedYears as string[]).includes('1404'),
      };
    }), { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toEqual({
      template: true, pettyCash: true, recurring: true, loan: true, fiscalLock: true,
    });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});

test('P2P deletion tombstones preserve receiver data and create a durable conflict before ACK', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const costCenter = {
      id: 'e2e-p2p-delete-cost-center-001', code: 'E2E-DELETE-CC',
      name: 'Deletion conflict fixture', manager: '',
      monthlyBudgetIrr: 1_000_000, actualExpenseIrr: 0, status: 'فعال',
    };
    await a.page.evaluate((row) => (window as any).__hesabP2pTest.commitWithPeerIntents({
      billion_hesab_cost_centers_v2: [row],
    }, [{
      storageKey: 'billion_hesab_cost_centers_v2',
      payload: [row],
      operationId: 'e2e-p2p-cost-center-create-for-delete',
    }]), costCenter);
    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('costCenters');
      return (rows as any[]).some((row) => row.id === 'e2e-p2p-delete-cost-center-001');
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    await a.page.evaluate(() => (window as any).__hesabP2pTest.commitWithPeerIntents({
      billion_hesab_cost_centers_v2: [],
    }, [{
      storageKey: 'billion_hesab_cost_centers_v2',
      payload: [],
      operationId: 'e2e-p2p-cost-center-delete',
      deletedRecordIds: ['e2e-p2p-delete-cost-center-001'],
    }]));
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const conflicts = await (window as any).__hesabP2pTest.listConflicts();
      return conflicts.some((row: any) =>
        row.recordKey === 'billion_hesab_cost_centers_v2' &&
        Array.isArray(row.remotePayload) && row.remotePayload.length === 0 &&
        (row.localPayload as any[]).some((item) => item.id === 'e2e-p2p-delete-cost-center-001')
      );
    }), { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    await expect.poll(async () => b.page.evaluate(async () => {
      const rows = await (window as any).__hesabP2pTest.readLocalRecord('costCenters');
      return (rows as any[]).some((row) => row.id === 'e2e-p2p-delete-cost-center-001');
    }), { timeout: 10_000 }).toBe(true);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});

test('bank reconciliation review events sync durably and concurrent peer decisions require a later explicit resolution', async ({ browser }) => {
  test.setTimeout(210_000);
  const { a, b } = await pairDevices(browser);
  try {
    const report = {
      sessionId: 'bank-reconciliation-p2p-review-e2e-001',
      createdAt: '2026-12-24T10:00:00.000Z',
      bankAccountCode: '10201',
      rows: [{
        statementLine: {
          id: 'bank-line-p2p-001', rowIndex: 1, date: '1404/09/03',
          description: 'واریز آزمایشی', referenceNumber: 'BR-P2P-001',
          depositIrr: 125000, withdrawalIrr: 0, reportedBalanceIrr: 125000,
        },
        confidence: 'exact_ref_amount',
        suggestedMatch: {
          lineKey: 'journal-line-p2p-001', voucherId: 'voucher-p2p-001',
          voucherNumber: 'JV-P2P-001', date: '1404/09/03',
          description: 'واریز آزمایشی', amountIrr: 125000,
          dateDiffDays: 0, score: 100, reason: 'reference and amount match',
        },
        alternativeCandidates: [],
        isDuplicateInStatement: false,
        duplicateOfRowIds: [],
        reviewStatus: 'pending_review',
      }],
      unmatchedBookLines: [],
      summary: {
        bankAccountCode: '10201', statementLineCount: 1, bookLineCount: 1,
        matchedAutoCount: 1, ambiguousCount: 0, unmatchedBankCount: 0,
        unmatchedBookCount: 0, duplicateStatementCount: 0, confirmedCount: 0,
        pendingReviewCount: 1, bookEndingBalanceIrr: 125000,
        statementNetMovementIrr: 125000, statementEndingBalanceIrr: 125000,
        bankVsBookDifferenceIrr: 0, unmatchedBankNetIrr: 0,
        unmatchedBookNetIrr: 0, isFullyReviewed: false,
      },
    };
    const decisionA = {
      statementRowId: 'bank-line-p2p-001', reviewStatus: 'confirmed',
      linkedVoucherId: 'voucher-p2p-001', reviewedBy: 'reviewer A',
      reviewedAt: '2026-12-24T10:01:00.000Z',
    };
    const decisionB = {
      statementRowId: 'bank-line-p2p-001', reviewStatus: 'rejected',
      reviewedBy: 'reviewer B', reviewedAt: '2026-12-24T10:02:00.000Z',
    };
    const withDecision = (status: 'confirmed' | 'rejected', reviewer: string, reviewedAt: string) => ({
      ...report,
      rows: report.rows.map((row) => ({
        ...row,
        reviewStatus: status,
        ...(status === 'confirmed' ? { linkedVoucherId: 'voucher-p2p-001' } : {}),
        reviewedBy: reviewer,
        reviewedAt,
      })),
      summary: {
        ...report.summary,
        confirmedCount: status === 'confirmed' ? 1 : 0,
        pendingReviewCount: 0,
        isFullyReviewed: true,
      },
    });

    await Promise.all([
      a.page.evaluate((value) =>
        (window as any).__hesabP2pTest.saveBankReconciliationSession(value, 'bank-statement.csv'),
      report),
      b.page.evaluate((value) =>
        (window as any).__hesabP2pTest.saveBankReconciliationSession(value, 'bank-statement.csv'),
      report),
    ]);

    const [savedA, savedB] = await Promise.all([
      a.page.evaluate(({ value, decision }) =>
        (window as any).__hesabP2pTest.saveBankReconciliationSession(value, 'bank-statement.csv', decision, true),
      { value: withDecision('confirmed', 'reviewer A', decisionA.reviewedAt), decision: decisionA }),
      b.page.evaluate(({ value, decision }) =>
        (window as any).__hesabP2pTest.saveBankReconciliationSession(value, 'bank-statement.csv', decision, true),
      { value: withDecision('rejected', 'reviewer B', decisionB.reviewedAt), decision: decisionB }),
    ]);
    expect(savedA.reviewEvents).toHaveLength(1);
    expect(savedB.reviewEvents).toHaveLength(1);

    await expect.poll(async () => b.page.evaluate(async () => {
      const session = await (window as any).__hesabP2pTest.loadLastBankReconciliationSession();
      return {
        events: session?.reviewEvents?.length ?? 0,
        status: session?.report?.rows?.[0]?.reviewStatus,
      };
    }), { timeout: 45_000, intervals: [250, 500, 1000, 2000] }).toEqual({ events: 2, status: 'pending_review' });

    await expect.poll(async () => a.page.evaluate(async () => {
      const session = await (window as any).__hesabP2pTest.loadLastBankReconciliationSession();
      return {
        events: session?.reviewEvents?.length ?? 0,
        status: session?.report?.rows?.[0]?.reviewStatus,
      };
    }), { timeout: 45_000, intervals: [250, 500, 1000, 2000] }).toEqual({ events: 2, status: 'pending_review' });

    const currentA = await a.page.evaluate(() =>
      (window as any).__hesabP2pTest.loadLastBankReconciliationSession(),
    );
    const resolution = {
      statementRowId: 'bank-line-p2p-001',
      reviewStatus: 'confirmed',
      linkedVoucherId: 'voucher-p2p-001',
      reviewedBy: 'reviewer A',
      reviewedAt: '2026-12-24T10:03:00.000Z',
    };
    const resolvedReport = {
      ...currentA.report,
      rows: currentA.report.rows.map((row: any) => ({
        ...row,
        reviewStatus: 'confirmed',
        linkedVoucherId: 'voucher-p2p-001',
        reviewedBy: 'reviewer A',
        reviewedAt: resolution.reviewedAt,
      })),
      summary: { ...currentA.report.summary, confirmedCount: 1, pendingReviewCount: 0, isFullyReviewed: true },
    };
    const resolved = await a.page.evaluate(({ value, decision }) =>
      (window as any).__hesabP2pTest.saveBankReconciliationSession(value, 'bank-statement.csv', decision, true),
    { value: resolvedReport, decision: resolution });
    expect(resolved.reviewEvents).toHaveLength(3);
    expect(resolved.reviewEvents[2].resolvesEventIds).toHaveLength(2);

    await expect.poll(async () => b.page.evaluate(async () => {
      const session = await (window as any).__hesabP2pTest.loadLastBankReconciliationSession();
      return {
        events: session?.reviewEvents?.length ?? 0,
        status: session?.report?.rows?.[0]?.reviewStatus,
        linkedVoucherId: session?.report?.rows?.[0]?.linkedVoucherId,
      };
    }), { timeout: 45_000, intervals: [250, 500, 1000, 2000] }).toEqual({
      events: 3,
      status: 'confirmed',
      linkedVoucherId: 'voucher-p2p-001',
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [250, 500, 1000, 2000] }).toBe(0);
    await expect.poll(async () => b.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, a.id),
    { timeout: 30_000, intervals: [250, 500, 1000, 2000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('invoice and FIFO inventory publication intents survive reload and apply on the paired device', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    const invoice = {
      id: 'e2e-p2p-invoice-publication',
      invoiceNumber: 'E2E-P2P-INV-001',
      invoiceType: 'فروش',
      partyName: 'P2P test customer',
      warehouse: 'انبار مرکزی',
      date: '2026-12-24',
      dueDate: '2027-01-24',
      subtotal: 1000,
      discountAmount: 0,
      vatAmount: 0,
      amount: 1000,
      paidAmount: 0,
      creditAmount: 0,
      currencyCode: 'IRR',
      exchangeRate: 1,
      daysOverdue: 0,
      status: 'ارسال شده',
      paymentTerms: 'نقدی',
      items: [],
    };
    const inventoryItem = {
      id: 'e2e-p2p-fifo-inventory',
      sku: 'E2E-P2P-FIFO-001',
      name: 'P2P FIFO test item',
      category: 'مواد اولیه',
      warehouse: 'انبار مرکزی',
      unit: 'کیلوگرم',
      qtyOnHand: 12,
      reorderPoint: 2,
      fifoUnitCost: 25,
      totalValue: 300,
      lastBatchDate: '2026-12-24',
      lotNumber: 'E2E-FIFO-LOT-001',
      cartonCount: 1,
    };
    await a.page.evaluate(({ invoice, inventoryItem }) => {
      const api = (window as any).__hesabP2pTest;
      return api.commitWithPeerIntents({
        billion_hesab_invoices_v2: [invoice],
        billion_hesab_inventory_v2: [inventoryItem],
      }, [
        { storageKey: 'billion_hesab_invoices_v2', payload: [invoice], operationId: 'e2e-invoice-publication-op' },
        { storageKey: 'billion_hesab_inventory_v2', payload: [inventoryItem], operationId: 'e2e-fifo-inventory-publication-op' },
      ]);
    }, { invoice, inventoryItem });

    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => row.id).sort(), b.id),
    { timeout: 40_000, intervals: [100, 250, 500, 1000] }).toEqual([
      'e2e-fifo-inventory-publication-op',
      'e2e-invoice-publication-op',
    ]);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => b.page.evaluate(async () => {
      const api = (window as any).__hesabP2pTest;
      const [invoices, inventory] = await Promise.all([
        api.readLocalRecord('invoices'),
        api.readLocalRecord('inventory'),
      ]);
      return {
        invoice: (invoices as any[]).some((row) => row.id === 'e2e-p2p-invoice-publication'),
        inventory: (inventory as any[]).some((row) => row.id === 'e2e-p2p-fifo-inventory'),
      };
    }), { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toEqual({
      invoice: true,
      inventory: true,
    });

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
  } finally {
    await closeDevices([a, b]);
  }
});


test('invoice numbering settings synchronize monotonically across two durable browser databases', async ({ browser }) => {
  test.setTimeout(150_000);
  const { a, b } = await pairDevices(browser);
  try {
    const operationId = 'e2e-invoice-settings-monotonic-sequence-001';
    const senderSettings = { ...DEFAULT_INVOICE_SETTINGS, nextInvoiceSeq: DEFAULT_INVOICE_SETTINGS.nextInvoiceSeq + 7 };
    await a.page.evaluate(async ({ storageKey, payload, operationId }) => {
      await (window as any).__hesabP2pTest.commitWithPeerIntent(storageKey, payload, operationId);
      await (window as any).__hesabP2pTest.flushOutbox();
    }, { storageKey: 'billion_hesab_invoice_settings_v2', payload: senderSettings, operationId });

    await expect.poll(async () => b.page.evaluate(async (key) => {
      const value = await (window as any).__hesabP2pTest.readLocalRecord(key);
      return value?.nextInvoiceSeq ?? null;
    }, 'invoiceSettings'), { timeout: 45_000, intervals: [100, 250, 500, 1000] })
      .toBe(senderSettings.nextInvoiceSeq);

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    // Re-open the receiver from its own persisted browser profile. The merged
    // sequence must survive a full page reload, not merely React state updates.
    await b.page.reload();
    await b.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await b.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => b.page.evaluate(async (key) => {
      const value = await (window as any).__hesabP2pTest.readLocalRecord(key);
      return value?.nextInvoiceSeq ?? null;
    }, 'invoiceSettings'), { timeout: 30_000, intervals: [100, 250, 500, 1000] })
      .toBe(senderSettings.nextInvoiceSeq);
  } finally {
    await closeDevices([a, b]);
  }
});

test('full demo reset publishes durable tombstones to a paired device and preserves fiscal-year locks', async ({ browser }) => {
  test.setTimeout(180_000);
  const openSeededDevice = async (name: string): Promise<Device> => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('billion_hesab_journals_v2', JSON.stringify([{
        id: 'e2e-demo-reset-removed-journal',
        docNumber: 'E2E-RESET-REMOVE',
        date: '2026-12-24',
        description: 'record must be removed by full demo reset',
        accountCode: '1001',
        accountName: 'صندوق',
        debit: 11,
        credit: 0,
        status: 'قطعی',
      }]));
      localStorage.setItem('hesab_locked_fiscal_years', JSON.stringify(['1404']));
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
    await page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    const id = await page.evaluate(async () => (window as any).__hesabP2pTest.ensureIdentity().then((identity: { deviceId: string }) => identity.deviceId));
    return { context, page, id, name };
  };

  const a = await openSeededDevice('reset-device-a');
  const b = await openSeededDevice('reset-device-b');
  try {
    const pair = async (device: Device, remote: Device) => device.page.evaluate(
      ({ remoteId, remoteName, token }) => (window as any).__hesabP2pTest.pairWith(remoteId, remoteName, token),
      { remoteId: remote.id, remoteName: remote.name, token: TOKEN },
    );
    await Promise.all([pair(a, b), pair(b, a)]);
    await connectDevices(a, b);

    const seededRows = await Promise.all([
      a.page.evaluate(() => (window as any).__hesabP2pTest.readLocalRecord('journals')),
      b.page.evaluate(() => (window as any).__hesabP2pTest.readLocalRecord('journals')),
    ]);
    expect(JSON.stringify(seededRows)).toContain('e2e-demo-reset-removed-journal');

    // Keep the paired devices offline while reset commits so the test can inspect
    // the durable outbox before any delivery or acknowledgement occurs.
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);

    const sidebar = a.page.getByRole('complementary', { name: 'نوار کشویی ماژول‌های بیلیون حساب' });
    await sidebar.hover();
    await sidebar.getByPlaceholder('جست‌وجوی سریع ماژول...').fill('تنظیمات سیستم');
    await sidebar.getByRole('button', { name: 'تنظیمات سیستم', exact: true }).click();
    const dialog = a.page.getByRole('dialog', { name: 'تنظیمات کاربری، شرکت و فاکتور' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'اسنپ‌شات محلی و پشتیبان' }).click();
    await dialog.getByRole('button', { name: 'بازنشانی کامل برنامه' }).click();

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).some((row: any) =>
        row.packet?.storageKey === 'billion_hesab_journals_v2' &&
        (row.packet?.deletedRecordIds ?? []).includes('e2e-demo-reset-removed-journal')), b.id),
    { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    const pendingBeforeReconnect = await a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).map((row: any) => ({
        id: row.id,
        storageKey: row.packet?.storageKey,
        deletedRecordIds: row.packet?.deletedRecordIds ?? [],
      })), b.id);
    expect(pendingBeforeReconnect.some((row: any) => row.storageKey === 'billion_hesab_journals_v2')).toBe(true);
    expect(pendingBeforeReconnect.some((row: any) => row.deletedRecordIds.includes('e2e-demo-reset-removed-journal'))).toBe(true);

    const localLocks = await a.page.evaluate(() => (window as any).__hesabP2pTest.readLocalRecord('lockedFiscalYears'));
    expect(localLocks).toContain('1404');

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 60_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    const operationIds = pendingBeforeReconnect.map((row: any) => row.id);
    const receiverState = await b.page.evaluate(async (ids: string[]) => {
      const api = (window as any).__hesabP2pTest;
      const [journals, locks, received, conflicts] = await Promise.all([
        api.readLocalRecord('journals'),
        api.readLocalRecord('lockedFiscalYears'),
        Promise.all(ids.map((id) => api.hasReceived(id))),
        api.listConflicts(),
      ]);
      return {
        hasRemovedJournal: (journals as any[]).some((row) => row.id === 'e2e-demo-reset-removed-journal'),
        locks,
        allReceived: received.every(Boolean),
        journalDeletionConflict: conflicts.some((item: any) =>
          item.recordKey === 'billion_hesab_journals_v2' &&
          item.status !== 'resolved' &&
          item.localPayload?.some?.((row: any) => row.id === 'e2e-demo-reset-removed-journal')),
      };
    }, operationIds);
    expect(receiverState).toEqual({
      hasRemovedJournal: true,
      locks: ['1404'],
      allReceived: true,
      journalDeletionConflict: true,
    });

    await b.page.reload();
    await b.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await b.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    const recovered = await b.page.evaluate(async (ids: string[]) => {
      const api = (window as any).__hesabP2pTest;
      const [journals, locks, received, conflicts] = await Promise.all([
        api.readLocalRecord('journals'),
        api.readLocalRecord('lockedFiscalYears'),
        Promise.all(ids.map((id) => api.hasReceived(id))),
        api.listConflicts(),
      ]);
      return {
        hasRemovedJournal: (journals as any[]).some((row) => row.id === 'e2e-demo-reset-removed-journal'),
        locks,
        allReceived: received.every(Boolean),
        journalDeletionConflict: conflicts.some((item: any) =>
          item.recordKey === 'billion_hesab_journals_v2' &&
          item.status !== 'resolved' &&
          item.localPayload?.some?.((row: any) => row.id === 'e2e-demo-reset-removed-journal')),
      };
    }, operationIds);
    expect(recovered).toEqual({
      hasRemovedJournal: true,
      locks: ['1404'],
      allReceived: true,
      journalDeletionConflict: true,
    });
  } finally {
    await closeDevices([a, b]);
  }
});


test('sender restart preserves an unacknowledged P2P operation and delivers it after reconnect', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);
    await expect.poll(async () => a.page.evaluate(() =>
      (window as any).__hesabP2pTest.connectedPeers().length), { timeout: 10_000 }).toBe(0);

    const operationId = 'e2e-p2p-sender-restart-001';
    const journal = {
      id: 'e2e-p2p-sender-restart-journal',
      docNumber: 'E2E-P2P-RESTART',
      date: '2026-12-24',
      description: 'durable sender outbox survives a full page restart',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 1850,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    const beforeRestart = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(beforeRestart).toHaveLength(1);
    expect(beforeRestart[0].id).toBe(operationId);
    expect(beforeRestart[0].acknowledgedDeviceIds).not.toContain(b.id);

    await a.page.reload();
    // A returning device may resume directly into the dashboard rather than
    // showing the first-run welcome screen again.
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    const afterRestart = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(afterRestart).toHaveLength(1);
    expect(afterRestart[0].id).toBe(operationId);
    expect(afterRestart[0].acknowledgedDeviceIds).not.toContain(b.id);

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).some((row) => row.id === recordId);
    }, { id: operationId, recordId: journal.id }), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 20_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    const received = await b.page.evaluate(() =>
      (window as any).__hesabP2pTest.readLocalRecord('journals'));
    expect((received as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
  } finally {
    await closeDevices([a, b]);
  }
});


test('receiver restart re-ACKs a durable inbox operation without duplicating its business record', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    // Simulate a receiver that committed the operation and inbox row but lost
    // the connection before its ACK could reach the sender.
    await b.page.evaluate(() => {
      (window as any).__releaseP2pAck = undefined;
      (window as any).__hesabP2pBeforeAck = () => new Promise<void>((resolve) => {
        (window as any).__releaseP2pAck = resolve;
      });
    });

    const operationId = 'e2e-p2p-receiver-restart-001';
    const journal = {
      id: 'e2e-p2p-receiver-restart-journal',
      docNumber: 'E2E-P2P-RECEIVER-RESTART',
      date: '1405/09/30',
      description: 'receiver inbox must survive restart and deduplicate retry',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 2650,
      credit: 0,
      status: 'قطعی',
    };
    const packet = {
      type: 'STATE_DELTA',
      fromDeviceId: a.id,
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    await a.page.evaluate(({ packet, operationId, targetId }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, [targetId]),
    { packet, operationId, targetId: b.id });

    await expect.poll(async () => b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return received && (records as any[]).some((row) => row.id === recordId);
    }, { id: operationId, recordId: journal.id }), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);

    const pendingBeforeRestart = await a.page.evaluate((peerId) =>
      (window as any).__hesabP2pTest.pendingFor(peerId), b.id);
    expect(pendingBeforeRestart).toHaveLength(1);
    expect(pendingBeforeRestart[0].id).toBe(operationId);
    expect(pendingBeforeRestart[0].acknowledgedDeviceIds).not.toContain(b.id);

    await b.page.reload();
    await b.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await b.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });

    const recovered = await b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return {
        received,
        matchingRows: (records as any[]).filter((row) => row.id === recordId).length,
      };
    }, { id: operationId, recordId: journal.id });
    expect(recovered).toEqual({ received: true, matchingRows: 1 });

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    const finalReceiver = await b.page.evaluate(async ({ id, recordId }) => {
      const api = (window as any).__hesabP2pTest;
      const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
      return {
        received,
        matchingRows: (records as any[]).filter((row) => row.id === recordId).length,
      };
    }, { id: operationId, recordId: journal.id });
    expect(finalReceiver).toEqual({ received: true, matchingRows: 1 });
  } finally {
    await closeDevices([a, b]);
  }
});


test('company settings publication intent survives reload and preserves a conflicting singleton for explicit resolution', async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairDevices(browser);
  try {
    await Promise.all([
      a.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), b.id),
      b.page.evaluate((remoteId) => (window as any).__hesabP2pTest.closePeer(remoteId), a.id),
    ]);

    const operationId = 'e2e-company-settings-publication-001';
    const receiverCompany = {
      companyName: 'Existing Receiver Company',
      nationalId: '14059876543',
      economicCode: '422222222222',
      registrationNumber: 'E2E-RECEIVER-001',
      fiscalYear: '1404',
      invoicePrefix: 'LOCAL',
      moadianMemoryId: 'E2E-LOCAL-MOID',
      address: 'Existing local company',
      phone: '02111111111',
      bankInfo: 'Existing local bank account',
      taxRate: 9,
    };
    const company = {
      companyName: 'P2P Company Acceptance',
      nationalId: '14051234567',
      economicCode: '411111111111',
      registrationNumber: 'E2E-REG-001',
      fiscalYear: '1405',
      invoicePrefix: 'P2P-E2E',
      moadianMemoryId: 'E2E-MOID-001',
      address: 'Offline acceptance fixture',
      phone: '02100000000',
      bankInfo: 'Test bank account',
      taxRate: 10,
    };

    // Seed a genuinely divergent, durable singleton on the receiver. Without
    // this fixture the receiver starts empty, so there is no conflict to retain.
    await b.page.evaluate(async (payload) => {
      await (window as any).__hesabP2pTest.commitLocalRecord('company', payload);
    }, receiverCompany);

    await a.page.evaluate(async ({ storageKey, payload, operationId }) => {
      await (window as any).__hesabP2pTest.commitWithPeerIntent(storageKey, payload, operationId);
    }, {
      storageKey: 'billion_hesab_company_v2',
      payload: company,
      operationId,
    });

    const committed = await readLocalPeerPublicationState(a.page);
    expect(committed.records).toContainEqual(expect.objectContaining({
      key: 'company',
      data: company,
    }));
    expect(committed.intents).toContainEqual(expect.objectContaining({ id: operationId }));

    // Simulate process death before handoff. Startup must move the durable
    // singleton publication intent into the per-peer journal.
    await a.page.reload();
    await a.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await a.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    await expect.poll(async () => a.page.evaluate(async (peerId) => {
      const api = (window as any).__hesabP2pTest;
      const [record, pending] = await Promise.all([
        api.readLocalRecord('company'),
        api.pendingFor(peerId),
      ]);
      return {
        companyName: record?.companyName,
        pending: pending.some((row: { id: string }) => row.id === 'e2e-company-settings-publication-001'),
      };
    }, b.id), { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toEqual({
      companyName: company.companyName,
      pending: true,
    });

    const receiverCompanyBefore = await b.page.evaluate(async () =>
      (window as any).__hesabP2pTest.readLocalRecord('company'));

    await connectDevices(a, b);
    await a.page.evaluate(() => (window as any).__hesabP2pTest.flushOutbox());

    // Company is a singleton. A divergent value already present on the receiver
    // must not be overwritten automatically; both versions must be durable.
    await expect.poll(async () => b.page.evaluate(async () => {
      const conflicts = await (window as any).__hesabP2pTest.listConflicts();
      return conflicts.find((row: { storageKey: string }) =>
        row.storageKey === 'billion_hesab_company_v2')?.remotePayload ?? null;
    }), { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toEqual(company);

    const receiverCompanyAfter = await b.page.evaluate(async () =>
      (window as any).__hesabP2pTest.readLocalRecord('company'));
    expect(receiverCompanyAfter).toEqual(receiverCompanyBefore);
    await expect.poll(async () => a.page.evaluate(async (peerId) =>
      (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, b.id),
    { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);

    await b.page.reload();
    await b.page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
    await b.page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
    const recovered = await b.page.evaluate(async () => ({
      company: await (window as any).__hesabP2pTest.readLocalRecord('company'),
      conflicts: await (window as any).__hesabP2pTest.listConflicts(),
    }));
    expect(recovered.company).toEqual(receiverCompanyBefore);
    expect(recovered.conflicts).toContainEqual(expect.objectContaining({
      storageKey: 'billion_hesab_company_v2',
      remotePayload: company,
      status: 'open',
    }));
  } finally {
    await closeDevices([a, b]);
  }
});
