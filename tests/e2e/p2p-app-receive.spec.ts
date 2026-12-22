import { expect, test, type BrowserContext, type Page } from '@playwright/test';

test.skip(process.env.P2P_E2E_DEV !== 'true', 'Runs against Vite dev so the actual App receive handler and WebRTC transport are loaded.');

const token = 'e2e-shared-pairing-token';
const journalsKey = 'billion_hesab_journals_v2';
const auditLogsKey = 'billion_hesab_audit_logs_v2';
const journalRecord = (id: string, marker: string) => ({
  id,
  docNumber: id,
  date: '1405/10/01',
  description: marker,
  accountCode: '1001',
  accountName: 'حساب آزمایشی',
  debit: 100,
  credit: 0,
  status: 'قطعی' as const,
  marker,
});

async function openSender(page: Page) {
  await page.goto('/tests/fixtures/p2p-harness.html');
  await expect(page.locator('#state')).toHaveText('ready');
}

async function openAppReceiver(page: Page) {
  await page.goto('./');
  await expect(page.locator('#root .relative.isolate.min-h-screen').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.dataset.hesabStorageReady === 'true'
  ), { timeout: 30_000 }).toBe(true);
  await page.evaluate(async () => {
    const transportUrl = new URL('/src/data/webrtcPeerTransport.ts', location.origin).href;
    const transport = await import(/* @vite-ignore */ transportUrl);
    const observed: Array<{ operationId: string; fromDeviceId: string; packet: unknown }> = [];
    (window as Window & { __appPeerOperations?: typeof observed }).__appPeerOperations = observed;
    transport.subscribeToPeerOperations(async (operationId: string, packet: unknown, fromDeviceId: string) => {
      observed.push({ operationId, fromDeviceId, packet });
      return false;
    });
  });
  // Wait until both the real App handler and this passive observer are registered.
  await expect.poll(() => page.evaluate(async () => {
    const transportUrl = new URL('/src/data/webrtcPeerTransport.ts', location.origin).href;
    const transport = await import(/* @vite-ignore */ transportUrl);
    return transport.getPeerOperationListenerCount();
  }), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);

  // The App can still finish its initial local-first metadata hydration after
  // the React shell and P2P listeners are visible. Lifecycle commits validate
  // an exact metadata baseline, so do not race that bootstrap with the packet.
  await expect.poll(() => page.evaluate(async () => {
    const databaseUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
    const database = await import(/* @vite-ignore */ databaseUrl);
    const snapshot = async () => JSON.stringify({
      lifecycle: await database.listLocalMetaEntries('meshLifecycle:'),
      lifecycleV2: await database.listLocalMetaEntries('meshLifecycleV2:event:'),
      tombstones: await database.listLocalMetaEntries('peerTombstone:'),
      auditLogs: await database.readLocalRecord('auditLogs'),
    });
    let previous = await snapshot();
    let stableSamples = 0;
    for (let attempt = 0; attempt < 24; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      const current = await snapshot();
      stableSamples = current === previous ? stableSamples + 1 : 0;
      if (stableSamples >= 3) return true;
      previous = current;
    }
    return false;
  }), { timeout: 12_000, intervals: [500] }).toBe(true);
}

async function seedLifecycleDelete(context: BrowserContext, operationId: string, recordId: string) {
  const page = await context.newPage();
  try {
    await openSender(page);
    await page.evaluate(async ({ operationId, recordId, journalsKey, auditLogsKey }) => {
      const storageUrl = new URL('/src/data/storage.ts', location.origin).href;
      const storage = await import(/* @vite-ignore */ storageUrl);
      const eventId = `app-sender:${operationId}:delete-seed`;
      const event = {
        schemaVersion: 1,
        id: eventId,
        originDeviceId: 'app-sender',
        storageKey: journalsKey,
        recordId,
        kind: 'delete',
        supersedes: [],
      };
      await storage.commitDurableStorageBatch({ [journalsKey]: [], [auditLogsKey]: [] }, [], {
        queueP2P: false,
        receivedLifecycleEvents: [event],
        receivedTombstones: [{
          storageKey: journalsKey,
          records: [{ id: recordId }],
          lifecycleEventId: eventId,
        }],
      });
    }, { operationId, recordId, journalsKey, auditLogsKey });
  } finally {
    await page.close();
  }
}


async function pairSenderWithApp(sender: Page, receiver: Page) {
  const offer = await sender.evaluate(({ token }) =>
    window.p2pHarness.offer('app-sender', 'App Sender', 'app-receiver', token), { token });
  const answer = await receiver.evaluate(async ({ offer, token }) => {
    const transportUrl = new URL('/src/data/webrtcPeerTransport.ts', location.origin).href;
    const transport = await import(/* @vite-ignore */ transportUrl);
    return transport.acceptPeerOffer(offer, {
      localDeviceId: 'app-receiver',
      localDeviceName: 'App Receiver',
      remoteDeviceId: 'app-sender',
      sharedToken: token,
    });
  }, { offer, token });
  await sender.evaluate(({ answer }) =>
    window.p2pHarness.acceptAnswer(answer, 'app-sender'), { answer });
  await expect.poll(() => sender.evaluate(() =>
    window.p2pHarness.connected()), { timeout: 15_000 }).toContain('app-receiver');
  await expect.poll(() => receiver.evaluate(async () => {
    const transportUrl = new URL('/src/data/webrtcPeerTransport.ts', location.origin).href;
    const transport = await import(/* @vite-ignore */ transportUrl);
    return transport.getConnectedPeerDeviceIds();
  }), { timeout: 15_000 }).toContain('app-sender');
}

async function sendOperation(sender: Page, operationId: string, packet: unknown) {
  expect(await sender.evaluate(({ operationId, packet }) =>
    window.p2pHarness.send('app-receiver', operationId, packet), { operationId, packet })).toBe(true);
}

async function readReceiverJournal(receiver: Page) {
  return receiver.evaluate(async () => {
    const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
    const database = await import(/* @vite-ignore */ moduleUrl);
    return database.readLocalRecord<Array<{ id: string; marker: string }>>('journals');
  });
}

async function readReceiverAudit(receiver: Page) {
  return receiver.evaluate(async () => {
    const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
    const database = await import(/* @vite-ignore */ moduleUrl);
    return database.readLocalRecord<Array<{ action?: string; module?: string }>>('auditLogs');
  });
}

async function readReceiverInbox(receiver: Page, operationId: string) {
  return receiver.evaluate(async (id) => {
    const journalUrl = new URL('/src/data/peerOperationJournal.ts', location.origin).href;
    const journal = await import(/* @vite-ignore */ journalUrl);
    return journal.hasReceivedPeerOperation(id);
  }, operationId);
}

test('actual App STATE_DELTA handler commits lifecycle, journal and inbox before ACK; rejects then retries invalid history', async ({ browser }) => {
  test.setTimeout(120_000);
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  try {
    const operationId = 'app-handler-delta-retry';
    const record = journalRecord('app-handler-delta-journal', operationId);
    await seedLifecycleDelete(receiverContext, operationId, record.id);
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    await Promise.all([openSender(sender), openAppReceiver(receiver)]);
    await pairSenderWithApp(sender, receiver);

    const basePacket = {
      type: 'STATE_DELTA',
      fromDeviceId: 'app-sender',
      fromName: 'App Sender',
      sentAt: new Date().toISOString(),
      storageKey: journalsKey,
      payload: [record],
    };

    const auditBeforeInvalidPacket = await readReceiverAudit(receiver);
    await sendOperation(sender, operationId, {
      ...basePacket,
      lifecycleEvents: [{
        schemaVersion: 2,
        id: 'invalid-lifecycle-event',
        originDeviceId: 'app-sender',
        storageKey: journalsKey,
        recordId: record.id,
        kind: 'restore',
        supersedes: [],
      }],
    });
    await expect.poll(() => sender.evaluate(() =>
      window.p2pHarness.acknowledgements.some((ack) => ack.operationId === 'app-handler-delta-retry')
    ), { timeout: 5_000 }).toBe(false);
    await expect(receiver.getByText(/رویداد چرخهٔ عمر نامعتبر بود/)).toBeVisible();
    expect(await readReceiverInbox(receiver, operationId)).toBe(false);
    expect(await readReceiverAudit(receiver)).toEqual(auditBeforeInvalidPacket);
    expect((await readReceiverJournal(receiver) ?? []).some((row: { id: string }) => row.id === record.id)).toBe(false);

    await sendOperation(sender, operationId, {
      ...basePacket,
      lifecycleEvents: [{
        schemaVersion: 1,
        id: 'app-sender:app-handler-delta-retry:restore',
        originDeviceId: 'app-sender',
        storageKey: journalsKey,
        recordId: record.id,
        kind: 'restore',
        supersedes: ['app-sender:app-handler-delta-retry:delete-seed'],
      }],
    });
    await expect.poll(() => sender.evaluate((expectedOperationId) =>
      window.p2pHarness.acknowledgements.filter((ack) => ack.operationId === expectedOperationId),
      operationId
    ), { timeout: 15_000 }).toHaveLength(1);
    expect(await readReceiverJournal(receiver)).toEqual(expect.arrayContaining([record]));
    expect(await readReceiverInbox(receiver, operationId)).toBe(true);
    expect(await readReceiverAudit(receiver)).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'دریافت تغییر از همتا', module: 'همگام‌سازی P2P' }),
    ]));
    const lifecycle = await receiver.evaluate(async () => {
      const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ moduleUrl);
      return database.listLocalMetaEntries('meshLifecycle:');
    });
    expect(lifecycle).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'meshLifecycle:app-sender:app-handler-delta-retry:delete-seed' }),
      expect.objectContaining({ key: 'meshLifecycle:app-sender:app-handler-delta-retry:restore' }),
    ]));
    const tombstones = await receiver.evaluate(async () => {
      const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ moduleUrl);
      return database.listLocalMetaEntries('peerTombstone:');
    });
    expect(tombstones).toEqual([]);

  } finally {
    await Promise.all([senderContext.close(), receiverContext.close()]);
  }
});

test('actual App STATE_BATCH handler atomically persists multiple records and the inbound inbox marker', async ({ browser }) => {
  test.setTimeout(120_000);
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  try {
    const operationId = 'app-handler-batch-commit';
    const first = journalRecord('app-handler-batch-journal-a', operationId);
    await seedLifecycleDelete(receiverContext, operationId, first.id);
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    await Promise.all([openSender(sender), openAppReceiver(receiver)]);
    await pairSenderWithApp(sender, receiver);

    const second = journalRecord('app-handler-batch-journal-b', operationId);
    const packet = {
      type: 'STATE_BATCH',
      fromDeviceId: 'app-sender',
      fromName: 'App Sender',
      sentAt: new Date().toISOString(),
      changes: [{
        storageKey: journalsKey,
        payload: [first, second],
        lifecycleEvents: [{
          schemaVersion: 1,
          id: 'app-sender:app-handler-batch-commit:restore',
          originDeviceId: 'app-sender',
          storageKey: journalsKey,
          recordId: first.id,
          kind: 'restore',
          supersedes: ['app-sender:app-handler-batch-commit:delete-seed'],
        }],
      }],
    };
    await sendOperation(sender, operationId, packet);
    await expect.poll(() => receiver.evaluate(() =>
      (window as Window & { __appPeerOperations?: unknown[] }).__appPeerOperations?.length ?? 0
    )).toBeGreaterThan(0);
    await expect.poll(async () => {
      const acknowledgementCount = await sender.evaluate(() =>
        window.p2pHarness.acknowledgements.filter((ack) => ack.operationId === 'app-handler-batch-commit').length
      );
      const receiverFailure = await receiver.evaluate(() => {
        const text = document.body.innerText;
        return text.match(/بستهٔ چندبخشی P2P ذخیره نشد؛ هیچ بخشی اعمال نشد[^\\n]*/)?.[0] ?? null;
      });
      return { acknowledgementCount, receiverFailure };
    }, { timeout: 15_000 }).toMatchObject({ acknowledgementCount: 1, receiverFailure: null });

    const journals = await readReceiverJournal(receiver);
    expect(journals).toEqual(expect.arrayContaining([first, second]));
    expect(await readReceiverInbox(receiver, operationId)).toBe(true);
    const lifecycle = await receiver.evaluate(async () => {
      const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ moduleUrl);
      return database.listLocalMetaEntries('meshLifecycle:');
    });
    expect(lifecycle).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'meshLifecycle:app-sender:app-handler-batch-commit:delete-seed' }),
      expect.objectContaining({ key: 'meshLifecycle:app-sender:app-handler-batch-commit:restore' }),
    ]));
    const tombstones = await receiver.evaluate(async () => {
      const moduleUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ moduleUrl);
      return database.listLocalMetaEntries('peerTombstone:');
    });
    expect(tombstones).toEqual([]);

  } finally {
    await Promise.all([senderContext.close(), receiverContext.close()]);
  }
});


test('actual App STATE_BATCH handler rejects lifecycle metadata outside the batch before ACK and accepts a corrected retry', async ({ browser }) => {
  test.setTimeout(120_000);
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  const operationId = 'app-handler-batch-invalid-retry';
  const record = journalRecord('app-handler-batch-invalid-journal', operationId);
  try {
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    await Promise.all([openSender(sender), openAppReceiver(receiver)]);
    await pairSenderWithApp(sender, receiver);

    const baseChange = { storageKey: journalsKey, payload: [record] };
    await sendOperation(sender, operationId, {
      type: 'STATE_BATCH',
      fromDeviceId: 'app-sender',
      fromName: 'App Sender',
      sentAt: new Date().toISOString(),
      changes: [{
        ...baseChange,
        lifecycleEvents: [{
          schemaVersion: 1,
          id: 'app-sender:app-handler-batch-invalid-retry:misrouted',
          originDeviceId: 'app-sender',
          storageKey: 'billion_hesab_invoices_v2',
          recordId: record.id,
          kind: 'delete',
          supersedes: [],
        }],
      }],
    });

    // Give the receiver transport time to process the invalid packet; a
    // synchronous "no ACK yet" assertion would pass before delivery occurs.
    await sender.waitForTimeout(1_000);
    expect(await receiver.evaluate(() =>
      (window as Window & { __appPeerOperations?: unknown[] }).__appPeerOperations?.length ?? 0
    )).toBeGreaterThan(0);
    expect(await sender.evaluate(() =>
      window.p2pHarness.acknowledgements.some((ack) => ack.operationId === 'app-handler-batch-invalid-retry')
    )).toBe(false);
    expect(await readReceiverInbox(receiver, operationId)).toBe(false);
    expect((await readReceiverJournal(receiver) ?? []).some((row: { id: string }) => row.id === record.id)).toBe(false);

    await sendOperation(sender, operationId, {
      type: 'STATE_BATCH',
      fromDeviceId: 'app-sender',
      fromName: 'App Sender',
      sentAt: new Date().toISOString(),
      changes: [baseChange],
    });
    await expect.poll(() => sender.evaluate((expectedOperationId) =>
      window.p2pHarness.acknowledgements.filter((ack) => ack.operationId === expectedOperationId),
      operationId
    ), { timeout: 15_000 }).toHaveLength(1);
    expect(await readReceiverJournal(receiver)).toEqual(expect.arrayContaining([record]));
    expect(await readReceiverInbox(receiver, operationId)).toBe(true);
  } finally {
    await Promise.all([senderContext.close(), receiverContext.close()]);
  }
});


declare global {
  interface Window {
    p2pHarness: {
      acknowledgements: Array<{ operationId: string; fromDeviceId: string }>;
      connected: () => string[];
      offer: (localId: string, localName: string, remoteId: string, token: string) => Promise<string>;
      acceptAnswer: (answer: string, localId: string) => Promise<void>;
      send: (deviceId: string, operationId: string, packet: unknown) => boolean;
    };
  }
}


test('actual App STATE_DELTA handler validates and durably stores matching schema-v2 shadow history before ACK', async ({ browser }) => {
  test.setTimeout(120_000);
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  try {
    const operationId = 'app-handler-delta-v2-shadow';
    const record = journalRecord('app-handler-delta-v2-journal', operationId);
    const deleteEventId = 'app-sender:app-handler-delta-v2-shadow:delete-seed';
    await seedLifecycleDelete(receiverContext, operationId, record.id);
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    await Promise.all([openSender(sender), openAppReceiver(receiver)]);
    await pairSenderWithApp(sender, receiver);

    const restoreV1 = {
      schemaVersion: 1,
      id: 'app-sender:app-handler-delta-v2-shadow:restore',
      originDeviceId: 'app-sender',
      storageKey: journalsKey,
      recordId: record.id,
      kind: 'restore',
      supersedes: [deleteEventId],
    };
    const restoreV2 = {
      ...restoreV1,
      schemaVersion: 2,
      originEpoch: 'app-sender-install-epoch-v2',
      originSequence: 1,
    };
    await sendOperation(sender, operationId, {
      type: 'STATE_DELTA',
      fromDeviceId: 'app-sender',
      fromName: 'App Sender',
      sentAt: new Date().toISOString(),
      storageKey: journalsKey,
      payload: [record],
      lifecycleEvents: [restoreV1],
      lifecycleEventsV2: [restoreV2],
    });

    await expect.poll(() => sender.evaluate((expectedOperationId) =>
      window.p2pHarness.acknowledgements.filter((ack) => ack.operationId === expectedOperationId),
      operationId
    ), { timeout: 15_000 }).toHaveLength(1);
    expect(await readReceiverJournal(receiver)).toEqual(expect.arrayContaining([record]));
    expect(await readReceiverInbox(receiver, operationId)).toBe(true);
    const v2Events = await receiver.evaluate(async () => {
      const databaseUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ databaseUrl);
      return database.listLocalMetaEntries('meshLifecycleV2:event:');
    });
    expect(v2Events).toEqual([
      expect.objectContaining({
        key: 'meshLifecycleV2:event:app-sender:app-handler-delta-v2-shadow:restore',
        value: expect.objectContaining({
          schemaVersion: 2,
          originDeviceId: 'app-sender',
          originEpoch: 'app-sender-install-epoch-v2',
          originSequence: 1,
          storageKey: journalsKey,
          recordId: record.id,
          kind: 'restore',
          supersedes: [deleteEventId],
        }),
      }),
    ]);
  } finally {
    await Promise.all([senderContext.close(), receiverContext.close()]);
  }
});


test('durable P2P sender outbox carries matching schema-v1 and schema-v2 lifecycle events', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await openSender(page);
    const record = journalRecord('sender-outbox-v2-journal', 'sender-outbox-v2');
    const result = await page.evaluate(async ({ journalsKey, auditLogsKey, record }) => {
      const storageUrl = new URL('/src/data/storage.ts', location.origin).href;
      const storage = await import(/* @vite-ignore */ storageUrl);
      const vaultUrl = new URL('/src/data/indexedDbVault.ts', location.origin).href;
      const vault = await import(/* @vite-ignore */ vaultUrl);
      const databaseUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ databaseUrl);
      const identity = await vault.ensureLocalMeshIdentity();
      await vault.savePairedPeerToIdb({
        deviceId: 'sender-outbox-v2-peer',
        deviceName: 'Receiver',
        publicKeyB64: 'test-public-key',
        fingerprint: 'test-fingerprint',
        outboundToken: 'test-outbound-token',
        inboundToken: 'test-inbound-token',
        pairedAt: new Date().toISOString(),
        status: 'paired',
      });
      // Seed an explicit durable present baseline, then exercise a real
      // delete -> restore transition. Lifecycle v1 models delete/restore,
      // not record creation; the restore must supersede the durable delete.
      await database.seedLocalRecordIfMissing('journals', [record]);
      await database.seedLocalRecordIfMissing('auditLogs', []);
      await storage.commitDurableStorageBatch({ [journalsKey]: [] });
      await storage.commitDurableStorageBatch({ [journalsKey]: [record] });
      const outbox = await database.listLocalMetaEntries('peerOutbox:');
      const matching = outbox.map((entry) => entry.value)
        .filter((entry) => entry.originDeviceId === identity.deviceId)
        .flatMap((entry: any) => {
          const packet = entry.packet;
          if (packet?.type === 'STATE_DELTA') return [{ packet, changes: [packet] }];
          if (packet?.type === 'STATE_BATCH' && Array.isArray(packet.changes)) {
            return [{ packet, changes: packet.changes }];
          }
          return [];
        })
        .flatMap((entry: any) => entry.changes.map((change) => ({
          packetType: entry.packet.type,
          change,
        })))
        .filter((entry: any) => entry.change.storageKey === journalsKey &&
          Array.isArray(entry.change.lifecycleEvents) &&
          entry.change.lifecycleEvents.some((event: any) => event.kind === 'restore'));
      return { matching, eventRows: await database.listLocalMetaEntries('meshLifecycleV2:event:') };
    }, { journalsKey, auditLogsKey, record });
    expect(result.matching).toHaveLength(1);
    const change = result.matching[0].change;
    const v1Restore = change.lifecycleEvents.find((event: any) => event.kind === 'restore');
    const v2Restore = change.lifecycleEventsV2.find((event: any) => event.kind === 'restore');
    expect(v1Restore).toEqual(expect.objectContaining({
      schemaVersion: 1, storageKey: journalsKey, recordId: record.id, kind: 'restore',
    }));
    expect(v2Restore).toEqual(expect.objectContaining({
      schemaVersion: 2,
      id: v1Restore.id,
      originDeviceId: expect.any(String),
      originEpoch: expect.any(String),
      originSequence: 2,
      storageKey: journalsKey,
      recordId: record.id,
      kind: 'restore',
      supersedes: v1Restore.supersedes,
    }));
    expect(result.eventRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: change.lifecycleEventsV2[0] }),
    ]));
  } finally {
    await context.close();
  }
});


test('durable P2P STATE_BATCH carries v1/v2 lifecycle events for each changed collection', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await openSender(page);
    const journal = journalRecord('sender-batch-v2-journal', 'sender-batch-v2');
    const invoice = { id: 'sender-batch-v2-invoice', docNumber: 'sender-batch-v2-invoice', marker: 'sender-batch-v2' };
    const result = await page.evaluate(async ({ journalsKey, invoicesKey, auditLogsKey, journal, invoice }) => {
      const storageUrl = new URL('/src/data/storage.ts', location.origin).href;
      const storage = await import(/* @vite-ignore */ storageUrl);
      const vaultUrl = new URL('/src/data/indexedDbVault.ts', location.origin).href;
      const vault = await import(/* @vite-ignore */ vaultUrl);
      const databaseUrl = new URL('/src/data/localDatabase.ts', location.origin).href;
      const database = await import(/* @vite-ignore */ databaseUrl);
      const identity = await vault.ensureLocalMeshIdentity();
      await vault.savePairedPeerToIdb({
        deviceId: 'sender-batch-v2-peer',
        deviceName: 'Batch Receiver',
        publicKeyB64: 'test-public-key',
        fingerprint: 'test-fingerprint',
        outboundToken: 'test-outbound-token',
        inboundToken: 'test-inbound-token',
        pairedAt: new Date().toISOString(),
        status: 'paired',
      });
      // Establish durable records, then delete and restore both collections
      // in each commit. Two eligible collection changes force STATE_BATCH.
      await database.seedLocalRecordIfMissing('journals', [journal]);
      await database.seedLocalRecordIfMissing('invoices', [invoice]);
      await database.seedLocalRecordIfMissing('auditLogs', []);
      await storage.commitDurableStorageBatch({ [journalsKey]: [], [invoicesKey]: [] });
      await storage.commitDurableStorageBatch({ [journalsKey]: [journal], [invoicesKey]: [invoice] });
      const outbox = await database.listLocalMetaEntries('peerOutbox:');
      const packets = outbox.map((entry) => entry.value)
        .filter((entry) => entry.originDeviceId === identity.deviceId)
        .map((entry: any) => entry.packet)
        .filter((packet: any) => packet?.type === 'STATE_BATCH' &&
          Array.isArray(packet.changes) &&
          packet.changes.some((change: any) => change.storageKey === journalsKey) &&
          packet.changes.some((change: any) => change.storageKey === invoicesKey) &&
          packet.changes.every((change: any) =>
            Array.isArray(change.lifecycleEvents) &&
            change.lifecycleEvents.some((event: any) => event.kind === 'restore')));
      return {
        packets,
        eventRows: await database.listLocalMetaEntries('meshLifecycleV2:event:'),
      };
    }, { journalsKey, invoicesKey: 'billion_hesab_invoices_v2', auditLogsKey, journal, invoice });
    expect(result.packets).toHaveLength(1);
    const packet = result.packets[0];
    expect(packet.changes).toHaveLength(2);
    const restoreEvents = packet.changes.flatMap((change: any) => {
      const v1 = change.lifecycleEvents?.find((event: any) => event.kind === 'restore');
      const v2 = change.lifecycleEventsV2?.find((event: any) => event.kind === 'restore');
      expect(v1).toEqual(expect.objectContaining({
        schemaVersion: 1, storageKey: change.storageKey, kind: 'restore',
      }));
      expect(v2).toEqual(expect.objectContaining({
        schemaVersion: 2, id: v1.id, storageKey: change.storageKey, kind: 'restore',
        originDeviceId: expect.any(String), originEpoch: expect.any(String),
        originSequence: expect.any(Number), supersedes: v1.supersedes,
      }));
      return [v2];
    });
    expect(restoreEvents.map((event: any) => event.storageKey).sort()).toEqual([journalsKey, 'billion_hesab_invoices_v2'].sort());
    expect(new Set(restoreEvents.map((event: any) => event.originSequence)).size).toBe(2);
    for (const event of restoreEvents) {
      expect(result.eventRows).toEqual(expect.arrayContaining([
        expect.objectContaining({ value: event }),
      ]));
    }
  } finally {
    await context.close();
  }
});
