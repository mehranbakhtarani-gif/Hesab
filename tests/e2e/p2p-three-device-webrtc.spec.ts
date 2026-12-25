import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

type Device = { context: BrowserContext; page: Page; id: string; name: string };
const TOKEN = 'playwright-three-device-shared-token';
const JOURNALS_KEY = 'billion_hesab_journals_v2';

async function openDevice(browser: Browser, name: string): Promise<Device> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, '[]');
  }, JOURNALS_KEY);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'حساب' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'ادامه به‌صورت آفلاین' }).click();
  await page.waitForFunction(() => Boolean((window as any).__hesabP2pTest), undefined, { timeout: 30_000 });
  await page.waitForFunction(() => (window as any).__hesabStorageReady === true, undefined, { timeout: 30_000 });
  const id = await page.evaluate(async () =>
    (window as any).__hesabP2pTest.ensureIdentity().then((identity: { deviceId: string }) => identity.deviceId));
  return { context, page, id, name };
}

async function pairAndConnect(a: Device, b: Device) {
  const pair = (device: Device, remote: Device) => device.page.evaluate(
    ({ remoteId, remoteName, token }) =>
      (window as any).__hesabP2pTest.pairWith(remoteId, remoteName, token),
    { remoteId: remote.id, remoteName: remote.name, token: TOKEN },
  );
  await Promise.all([pair(a, b), pair(b, a)]);
  const credentialsA = { localDeviceId: a.id, localDeviceName: a.name, remoteDeviceId: b.id, sharedToken: TOKEN };
  const credentialsB = { localDeviceId: b.id, localDeviceName: b.name, remoteDeviceId: a.id, sharedToken: TOKEN };
  const offer = await a.page.evaluate((credentials) =>
    (window as any).__hesabP2pTest.createOffer(credentials), credentialsA);
  const answer = await b.page.evaluate(({ offer, credentials }) =>
    (window as any).__hesabP2pTest.acceptOffer(offer, credentials), { offer, credentials: credentialsB });
  await a.page.evaluate(({ answer, localId }) =>
    (window as any).__hesabP2pTest.acceptAnswer(answer, localId), { answer, localId: a.id });
  await expect.poll(() => a.page.evaluate((remoteId) =>
    (window as any).__hesabP2pTest.connectedPeers().includes(remoteId), b.id),
  { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
  await expect.poll(() => b.page.evaluate((remoteId) =>
    (window as any).__hesabP2pTest.connectedPeers().includes(remoteId), a.id),
  { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(true);
}

async function closeMesh(devices: Device[]) {
  await Promise.all(devices.map(async (device) => {
    await Promise.all(devices.filter((remote) => remote.id !== device.id).map((remote) =>
      device.page.evaluate((remoteId) =>
        (window as any).__hesabP2pTest?.closePeer(remoteId), remote.id).catch(() => undefined)));
    await device.context.close();
  }));
}

test('three isolated devices form a full WebRTC mesh and durably replicate one operation to both peers', async ({ browser }) => {
  test.setTimeout(300_000);
  const devices = await Promise.all([
    openDevice(browser, 'device-a'),
    openDevice(browser, 'device-b'),
    openDevice(browser, 'device-c'),
  ]);
  const [a, b, c] = devices;
  try {
    await pairAndConnect(a, b);
    await pairAndConnect(a, c);
    await pairAndConnect(b, c);

    const connected = await Promise.all(devices.map((device) =>
      device.page.evaluate(() => (window as any).__hesabP2pTest.connectedPeers())));
    for (let index = 0; index < devices.length; index += 1) {
      const expected = devices.filter((_, peerIndex) => peerIndex !== index).map((peer) => peer.id);
      expect(connected[index]).toEqual(expect.arrayContaining(expected));
    }

    const operationId = 'e2e-three-device-durable-broadcast-001';
    const journal = {
      id: 'e2e-three-device-journal',
      docNumber: 'E2E-P2P-THREE-DEVICE',
      date: '2026-12-25',
      description: 'one local commit replicated to two direct peers',
      accountCode: '1001',
      accountName: 'صندوق',
      debit: 2350,
      credit: 0,
      status: 'قطعی',
    };
    const targetIds = [b.id, c.id];
    const packet = {
      type: 'STATE_DELTA',
      fromName: 'device-a',
      storageKey: JOURNALS_KEY,
      payload: [journal],
      sentAt: new Date().toISOString(),
    };
    const queuedId = await a.page.evaluate(({ operationId, packet, targetIds }) =>
      (window as any).__hesabP2pTest.queuePacket(packet, operationId, targetIds),
    { operationId, packet, targetIds });
    expect(queuedId).toBe(operationId);

    for (const receiver of [b, c]) {
      await expect.poll(() => receiver.page.evaluate(async ({ id, recordId }) => {
        const api = (window as any).__hesabP2pTest;
        const [received, records] = await Promise.all([api.hasReceived(id), api.readLocalRecord('journals')]);
        return received && (records as any[]).some((row) => row.id === recordId);
      }, { id: operationId, recordId: journal.id }),
      { timeout: 45_000, intervals: [100, 250, 500, 1000] }).toBe(true);
    }

    for (const peer of [b, c]) {
      await expect.poll(() => a.page.evaluate(async (peerId) =>
        (await (window as any).__hesabP2pTest.pendingFor(peerId)).length, peer.id),
      { timeout: 30_000, intervals: [100, 250, 500, 1000] }).toBe(0);
    }

    for (const receiver of [b, c]) {
      const records = await receiver.page.evaluate(() =>
        (window as any).__hesabP2pTest.readLocalRecord('journals'));
      expect((records as any[]).filter((row) => row.id === journal.id)).toHaveLength(1);
    }
  } finally {
    await closeMesh(devices);
  }
});
