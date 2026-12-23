import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

type Device = { context: BrowserContext; page: Page; id: string; name: string };

const TOKEN = 'playwright-two-device-shared-token';
const JOURNALS_KEY = 'billion_hesab_journals_v2';

async function openDevice(browser: Browser, name: string): Promise<Device> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((journalsKey) => {
    localStorage.setItem(journalsKey, '[]');
  }, JOURNALS_KEY);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
  const id = await page.evaluate(async () => (window as any).__hesabP2pTest.ensureIdentity().then((identity: { deviceId: string }) => identity.deviceId));
  return { context, page, id, name };
}

async function pairDevices(browser: Browser) {
  const a = await openDevice(browser, 'device-a');
  const b = await openDevice(browser, 'device-b');
  const pair = async (device: Device, remote: Device) => device.page.evaluate(
    ({ remoteId, remoteName, token }) => (window as any).__hesabP2pTest.pairWith(remoteId, remoteName, token),
    { remoteId: remote.id, remoteName: remote.name, token: TOKEN },
  );
  await Promise.all([pair(a, b), pair(b, a)]);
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
