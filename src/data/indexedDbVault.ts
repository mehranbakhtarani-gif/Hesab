import { PairedPeerRecord, PairingChallenge, PairingResponderOffer } from '../types';

const DB_NAME = 'billion_hesab_vault_v1';
const DB_VERSION = 1;
const STORE_KV = 'state_kv';
const STORE_SNAPSHOTS = 'auto_snapshots';
const STORE_IDENTITY = 'mesh_identity';
const STORE_CHALLENGES = 'mesh_challenges';
const STORE_PEERS = 'mesh_peers';

export const MESH_CHANNEL_NAME = 'billion_hesab_mesh';

export interface LocalMeshIdentitySummary {
  deviceId: string;
  fingerprint: string;
  algorithm: 'Ed25519' | 'ECDSA-P256';
  publicKeyB64: string;
  createdAt: string;
  rotatedAt?: string;
}

interface StoredMeshIdentity extends LocalMeshIdentitySummary {
  id: 'primary';
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

interface StoredChallengeRecord {
  challengeId: string;
  expiresAt: string;
  consumed: boolean;
  issuerDeviceId: string;
}

export interface StorageHealthMetrics {
  idbAvailable: boolean;
  idbKeyCount: number;
  idbAutoSnapshots: number;
  pairedPeersCount: number;
  localFingerprint: string | null;
  quotaUsedMb: number | null;
  quotaTotalMb: number | null;
  quotaPct: number | null;
  persistentGranted: boolean;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_IDENTITY)) {
          db.createObjectStore(STORE_IDENTITY, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CHALLENGES)) {
          db.createObjectStore(STORE_CHALLENGES, { keyPath: 'challengeId' });
        }
        if (!db.objectStoreNames.contains(STORE_PEERS)) {
          db.createObjectStore(STORE_PEERS, { keyPath: 'deviceId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function mirrorToIndexedDb<T>(key: string, value: T): Promise<void> {
  const db = await openVaultDb();
  if (!db) throw new Error('مخزن پایدار IndexedDB در دسترس نیست؛ ذخیره‌سازی پشتیبان تأیید نشد.');

  const tx = db.transaction(STORE_KV, 'readwrite');
  tx.objectStore(STORE_KV).put({
    key,
    value,
    updatedAt: new Date().toISOString(),
  });

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ثبت پشتیبان IndexedDB ناموفق بود.'));
    tx.onabort = () => reject(tx.error ?? new Error('تراکنش پشتیبان IndexedDB لغو شد.'));
  });
}

export async function loadAllIndexedDbKv(): Promise<Record<string, unknown>> {
  const db = await openVaultDb();
  if (!db) return {};
  try {
    const tx = db.transaction(STORE_KV, 'readonly');
    const allRows = await idbReq<{ key: string; value: unknown }[]>(tx.objectStore(STORE_KV).getAll());
    const map: Record<string, unknown> = {};
    for (const row of allRows) {
      if (row && typeof row.key === 'string') {
        map[row.key] = row.value;
      }
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Checks if any localStorage keys are missing (e.g. cache wiped) while IndexedDB still retains them.
 * Restores recovered entries back into localStorage and returns their parsed payloads for React hydration.
 */
function stableStorageJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStorageJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStorageJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? String(value);
}

/**
 * Finds keys whose non-empty localStorage and IndexedDB copies disagree.
 * Divergent copies are deliberately not auto-resolved: legacy data has no
 * comparable revision, so choosing either side could destroy newer records.
 */
export function findDivergentStorageKeys(
  expectedKeys: string[],
  localValues: Record<string, string | null>,
  indexedDbValues: Record<string, unknown>,
): string[] {
  return expectedKeys.filter((key) => {
    const raw = localValues[key];
    if (raw === null || !(key in indexedDbValues)) return false;
    try {
      return stableStorageJson(JSON.parse(raw)) !== stableStorageJson(indexedDbValues[key]);
    } catch {
      return true;
    }
  });
}

export interface StorageRecoveryBundle {
  format: 'hesab-storage-recovery-v1';
  exportedAt: string;
  conflicts: Array<{
    key: string;
    localStorageRaw: string | null;
    indexedDbPresent: boolean;
    indexedDbValue?: unknown;
  }>;
}

export function buildStorageRecoveryBundle(
  expectedKeys: string[],
  localValues: Record<string, string | null>,
  indexedDbValues: Record<string, unknown>,
  exportedAt = new Date().toISOString(),
): StorageRecoveryBundle {
  const conflictingKeys = findDivergentStorageKeys(expectedKeys, localValues, indexedDbValues);
  return {
    format: 'hesab-storage-recovery-v1',
    exportedAt,
    conflicts: conflictingKeys.map((key) => ({
      key,
      localStorageRaw: localValues[key],
      indexedDbPresent: Object.prototype.hasOwnProperty.call(indexedDbValues, key),
      indexedDbValue: indexedDbValues[key],
    })),
  };
}

/** Reads both sides of each conflict without modifying either copy. */
export async function createStorageRecoveryBundle(expectedKeys: string[]): Promise<StorageRecoveryBundle> {
  if (typeof window === 'undefined') throw new Error('بازیابی فقط در محیط مرورگر قابل اجرا است.');
  const indexedDbValues = await loadAllIndexedDbKv();
  const localValues: Record<string, string | null> = {};
  for (const key of expectedKeys) localValues[key] = window.localStorage.getItem(key);
  return buildStorageRecoveryBundle(expectedKeys, localValues, indexedDbValues);
}

export async function recoverMissingKeysFromIndexedDb(
  expectedKeys: string[]
): Promise<{ recoveredKeys: string[]; recoveredValues: Record<string, unknown>; conflictingKeys: string[] }> {
  if (typeof window === 'undefined') {
    return { recoveredKeys: [], recoveredValues: {}, conflictingKeys: [] };
  }
  const allIdb = await loadAllIndexedDbKv();
  const recoveredKeys: string[] = [];
  const recoveredValues: Record<string, unknown> = {};
  const localValues: Record<string, string | null> = {};
  for (const key of expectedKeys) localValues[key] = window.localStorage.getItem(key);
  const conflictingKeys = findDivergentStorageKeys(expectedKeys, localValues, allIdb);

  for (const k of expectedKeys) {
    const inLs = localValues[k];
    if (inLs === null && k in allIdb && allIdb[k] !== undefined) {
      recoveredKeys.push(k);
      recoveredValues[k] = allIdb[k];
      try {
        window.localStorage.setItem(k, JSON.stringify(allIdb[k]));
      } catch {
        // localStorage may be tight; React state still receives recoveredValues
      }
    }
  }

  return { recoveredKeys, recoveredValues, conflictingKeys };
}

export async function clearIndexedDbVault(): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  const storeNames = [STORE_KV, STORE_SNAPSHOTS, STORE_CHALLENGES, STORE_PEERS];
  try {
    const tx = db.transaction(storeNames, 'readwrite');
    storeNames.forEach((s) => tx.objectStore(s).clear());
  } catch {
    // ignore
  }
}

export async function saveAutoSnapshotToIdb(snapshot: {
  id: string;
  label: string;
  createdAt: string;
  payloadJson: string;
}): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
    const store = tx.objectStore(STORE_SNAPSHOTS);
    store.put(snapshot);
    const all = await idbReq<{ id: string; createdAt: string }[]>(store.getAll());
    if (all.length > 15) {
      const sorted = [...all].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const old of sorted.slice(0, all.length - 15)) {
        store.delete(old.id);
      }
    }
  } catch {
    // ignore
  }
}

export interface AutoSnapshotMeta {
  id: string;
  label: string;
  createdAt: string;
  sizeKb: number;
}

export async function listAutoSnapshotsFromIdb(): Promise<AutoSnapshotMeta[]> {
  const db = await openVaultDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const rows = await idbReq<
      Array<{ id: string; label: string; createdAt: string; payloadJson: string }>
    >(tx.objectStore(STORE_SNAPSHOTS).getAll());
    return rows
      .filter((r) => r && typeof r.id === 'string')
      .map((r) => ({
        id: r.id,
        label: r.label,
        createdAt: r.createdAt,
        sizeKb: Math.max(1, Math.round((r.payloadJson?.length ?? 0) / 1024)),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function getAutoSnapshotFromIdb(
  id: string
): Promise<{ id: string; label: string; createdAt: string; payloadJson: string } | null> {
  const db = await openVaultDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const row = await idbReq<
      { id: string; label: string; createdAt: string; payloadJson: string } | undefined
    >(tx.objectStore(STORE_SNAPSHOTS).get(id));
    return row ?? null;
  } catch {
    return null;
  }
}

export async function deleteAutoSnapshotFromIdb(id: string): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
    tx.objectStore(STORE_SNAPSHOTS).delete(id);
  } catch {
    // ignore
  }
}

/* ------------------ WebCrypto P2P Mesh Identity & Pairing Protocol ------------------ */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function randomBase64(byteLen = 32): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

function generateDeviceId(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `bh-${hex.slice(0, 16)}`;
}

async function computePublicKeyFingerprint(spkiBytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', spkiBytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(':');
  return hex;
}

async function generateSigningKeyPair(): Promise<{
  algorithm: 'Ed25519' | 'ECDSA-P256';
  keyPair: CryptoKeyPair;
}> {
  // Non-extractable key generation per mesh pairing protocol; Ed25519 with clean ECDSA P-256 fallback
  try {
    const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    return { algorithm: 'Ed25519', keyPair: kp };
  } catch {
    const kp = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    return { algorithm: 'ECDSA-P256', keyPair: kp };
  }
}

async function signUtf8(
  privateKey: CryptoKey,
  algorithm: 'Ed25519' | 'ECDSA-P256',
  message: string
): Promise<string> {
  const data = new TextEncoder().encode(message);
  const sigBuf =
    algorithm === 'Ed25519'
      ? await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, data)
      : await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, data);
  return bytesToBase64(new Uint8Array(sigBuf));
}

async function verifyUtf8(
  publicKeyB64: string,
  algorithm: 'Ed25519' | 'ECDSA-P256',
  message: string,
  signatureB64: string
): Promise<boolean> {
  try {
    const spki = base64ToBytes(publicKeyB64);
    const algoImport =
      algorithm === 'Ed25519'
        ? { name: 'Ed25519' }
        : { name: 'ECDSA', namedCurve: 'P-256' };
    const pubKey = await crypto.subtle.importKey('spki', spki, algoImport, false, ['verify']);
    const encoded = new TextEncoder().encode(message);
    const dataBuf = new ArrayBuffer(encoded.byteLength);
    new Uint8Array(dataBuf).set(encoded);
    const sig = base64ToBytes(signatureB64);
    return algorithm === 'Ed25519'
      ? await crypto.subtle.verify({ name: 'Ed25519' }, pubKey, sig, dataBuf)
      : await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, sig, dataBuf);
  } catch {
    return false;
  }
}

async function loadOrCreateIdentity(): Promise<StoredMeshIdentity> {
  const db = await openVaultDb();
  if (db) {
    try {
      const tx = db.transaction(STORE_IDENTITY, 'readonly');
      const existing = await idbReq<StoredMeshIdentity | undefined>(
        tx.objectStore(STORE_IDENTITY).get('primary')
      );
      if (existing?.privateKey && existing?.publicKey && existing?.deviceId) {
        return existing;
      }
    } catch {
      // fall through and create new
    }
  }

  const { algorithm, keyPair } = await generateSigningKeyPair();
  const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeyB64 = bytesToBase64(new Uint8Array(spki));
  const fingerprint = await computePublicKeyFingerprint(spki);
  const identity: StoredMeshIdentity = {
    id: 'primary',
    deviceId: generateDeviceId(),
    fingerprint,
    algorithm,
    publicKeyB64,
    createdAt: new Date().toISOString(),
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
  };

  if (db) {
    try {
      const tx = db.transaction(STORE_IDENTITY, 'readwrite');
      tx.objectStore(STORE_IDENTITY).put(identity);
    } catch {
      // ignore
    }
  }
  return identity;
}

export async function ensureLocalMeshIdentity(): Promise<LocalMeshIdentitySummary> {
  const id = await loadOrCreateIdentity();
  return {
    deviceId: id.deviceId,
    fingerprint: id.fingerprint,
    algorithm: id.algorithm,
    publicKeyB64: id.publicKeyB64,
    createdAt: id.createdAt,
    rotatedAt: id.rotatedAt,
  };
}

export async function rotateLocalMeshIdentity(): Promise<LocalMeshIdentitySummary> {
  const prev = await loadOrCreateIdentity();
  const { algorithm, keyPair } = await generateSigningKeyPair();
  const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeyB64 = bytesToBase64(new Uint8Array(spki));
  const fingerprint = await computePublicKeyFingerprint(spki);
  const next: StoredMeshIdentity = {
    id: 'primary',
    deviceId: prev.deviceId,
    fingerprint,
    algorithm,
    publicKeyB64,
    createdAt: prev.createdAt,
    rotatedAt: new Date().toISOString(),
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
  };
  const db = await openVaultDb();
  if (db) {
    const tx = db.transaction(STORE_IDENTITY, 'readwrite');
    tx.objectStore(STORE_IDENTITY).put(next);
  }
  return {
    deviceId: next.deviceId,
    fingerprint: next.fingerprint,
    algorithm: next.algorithm,
    publicKeyB64: next.publicKeyB64,
    createdAt: next.createdAt,
    rotatedAt: next.rotatedAt,
  };
}

export async function createPairingInvitationChallenge(
  deviceName: string
): Promise<PairingChallenge> {
  const id = await loadOrCreateIdentity();
  const challengeId = `chl-${randomBase64(12).replace(/[^a-zA-Z0-9]/g, '')}`;
  const nonceB64 = randomBase64(24);
  const issuedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15-minute single-use window
  const payloadToSign = `${challengeId}|${id.deviceId}|${id.fingerprint}|${nonceB64}|${expiresAt}`;
  const signatureB64 = await signUtf8(id.privateKey, id.algorithm, payloadToSign);

  const db = await openVaultDb();
  if (db) {
    const tx = db.transaction(STORE_CHALLENGES, 'readwrite');
    tx.objectStore(STORE_CHALLENGES).put({
      challengeId,
      expiresAt,
      consumed: false,
      issuerDeviceId: id.deviceId,
    } satisfies StoredChallengeRecord);
  }

  return {
    version: 1,
    kind: 'challenge',
    challengeId,
    issuerDeviceId: id.deviceId,
    issuerDeviceName: deviceName || 'ایستگاه مدیریت اصلی',
    issuerPublicKeyB64: id.publicKeyB64,
    issuerFingerprint: id.fingerprint,
    algorithm: id.algorithm,
    nonceB64,
    issuedAt,
    expiresAt,
    signatureB64,
  };
}

export async function respondToPairingChallenge(
  challengeRaw: string,
  responderDeviceName: string
): Promise<{ offer: PairingResponderOffer; peer: PairedPeerRecord }> {
  const parsed = JSON.parse(challengeRaw) as PairingChallenge;
  if (!parsed || parsed.kind !== 'challenge' || !parsed.challengeId || !parsed.issuerPublicKeyB64) {
    throw new Error('ساختار کد دعوت همتاسازی (Challenge) معتبر نیست.');
  }
  if (new Date(parsed.expiresAt).getTime() < Date.now()) {
    throw new Error('مهلت ۱۵ دقیقه‌ای کد دعوت منقضی شده است.');
  }

  const spki = base64ToBytes(parsed.issuerPublicKeyB64);
  const computedFp = await computePublicKeyFingerprint(spki.buffer as ArrayBuffer);
  if (computedFp !== parsed.issuerFingerprint) {
    throw new Error('اثر انگشت کلید عمومی (SHA-256) با کد دعوت مطابقت ندارد.');
  }

  const payloadToVerify = `${parsed.challengeId}|${parsed.issuerDeviceId}|${parsed.issuerFingerprint}|${parsed.nonceB64}|${parsed.expiresAt}`;
  const validSig = await verifyUtf8(
    parsed.issuerPublicKeyB64,
    parsed.algorithm,
    payloadToVerify,
    parsed.signatureB64
  );
  if (!validSig) {
    throw new Error('امضای دیجیتال کد دعوت نامعتبر است.');
  }

  const db = await openVaultDb();
  if (db) {
    const tx = db.transaction(STORE_CHALLENGES, 'readwrite');
    const existing = await idbReq<StoredChallengeRecord | undefined>(
      tx.objectStore(STORE_CHALLENGES).get(parsed.challengeId)
    );
    if (existing?.consumed) {
      throw new Error('این کد دعوت قبلاً مصرف شده و امکان استفاده مجدد (Replay) وجود ندارد.');
    }
    tx.objectStore(STORE_CHALLENGES).put({
      challengeId: parsed.challengeId,
      expiresAt: parsed.expiresAt,
      consumed: true,
      issuerDeviceId: parsed.issuerDeviceId,
    } satisfies StoredChallengeRecord);
  }

  const id = await loadOrCreateIdentity();
  if (parsed.issuerDeviceId === id.deviceId) {
    throw new Error('نمی‌توانید همین دستگاه را با خودش جفت کنید (دستگاه همتای دیگری انتخاب نمایید).');
  }

  const tokenForIssuer = `tk-${randomBase64(24).replace(/[^a-zA-Z0-9]/g, '')}`;
  const issuedAt = new Date().toISOString();
  const offerSigPayload = `${parsed.challengeId}|${id.deviceId}|${id.fingerprint}|${tokenForIssuer}|${issuedAt}`;
  const signatureB64 = await signUtf8(id.privateKey, id.algorithm, offerSigPayload);

  const offer: PairingResponderOffer = {
    version: 1,
    kind: 'offer',
    challengeId: parsed.challengeId,
    responderDeviceId: id.deviceId,
    responderDeviceName: responderDeviceName || 'ایستگاه کاری همتا',
    responderPublicKeyB64: id.publicKeyB64,
    responderFingerprint: id.fingerprint,
    algorithm: id.algorithm,
    tokenForIssuer,
    issuedAt,
    signatureB64,
  };

  const peer: PairedPeerRecord = {
    deviceId: parsed.issuerDeviceId,
    deviceName: parsed.issuerDeviceName,
    publicKeyB64: parsed.issuerPublicKeyB64,
    fingerprint: parsed.issuerFingerprint,
    outboundToken: tokenForIssuer,
    inboundToken: tokenForIssuer,
    pairedAt: issuedAt,
    status: 'paired',
    lastHealthCheckAt: issuedAt,
  };

  await savePairedPeerToIdb(peer);
  return { offer, peer };
}

export async function acceptPairingResponderOffer(
  offerRaw: string
): Promise<PairedPeerRecord> {
  const parsed = JSON.parse(offerRaw) as PairingResponderOffer;
  if (!parsed || parsed.kind !== 'offer' || !parsed.challengeId || !parsed.responderPublicKeyB64) {
    throw new Error('ساختار پاسخ جفت‌سازی (Offer) معتبر نیست.');
  }

  const spki = base64ToBytes(parsed.responderPublicKeyB64);
  const computedFp = await computePublicKeyFingerprint(spki.buffer as ArrayBuffer);
  if (computedFp !== parsed.responderFingerprint) {
    throw new Error('اثر انگشت کلید همتا (SHA-256) مطابقت ندارد.');
  }

  const sigPayload = `${parsed.challengeId}|${parsed.responderDeviceId}|${parsed.responderFingerprint}|${parsed.tokenForIssuer}|${parsed.issuedAt}`;
  const validSig = await verifyUtf8(
    parsed.responderPublicKeyB64,
    parsed.algorithm,
    sigPayload,
    parsed.signatureB64
  );
  if (!validSig) {
    throw new Error('امضای دیجیتال پاسخ همتا نامعتبر است.');
  }

  const db = await openVaultDb();
  if (db) {
    const tx = db.transaction(STORE_CHALLENGES, 'readwrite');
    const store = tx.objectStore(STORE_CHALLENGES);
    const ch = await idbReq<StoredChallengeRecord | undefined>(store.get(parsed.challengeId));
    if (!ch) {
      throw new Error('چالش دعوت متناظر روی این دستگاه یافت نشد.');
    }
    if (ch.consumed) {
      throw new Error('این چالش دعوت قبلاً مصرف و بسته شده است.');
    }
    if (new Date(ch.expiresAt).getTime() < Date.now()) {
      throw new Error('مهلت اعتبار چالش دعوت به پایان رسیده است.');
    }
    store.put({ ...ch, consumed: true });
  }

  const peer: PairedPeerRecord = {
    deviceId: parsed.responderDeviceId,
    deviceName: parsed.responderDeviceName,
    publicKeyB64: parsed.responderPublicKeyB64,
    fingerprint: parsed.responderFingerprint,
    outboundToken: parsed.tokenForIssuer,
    inboundToken: parsed.tokenForIssuer,
    pairedAt: new Date().toISOString(),
    status: 'paired',
    lastHealthCheckAt: new Date().toISOString(),
  };

  await savePairedPeerToIdb(peer);
  return peer;
}

export async function loadPairedPeersFromIdb(): Promise<PairedPeerRecord[]> {
  const db = await openVaultDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE_PEERS, 'readonly');
    return await idbReq<PairedPeerRecord[]>(tx.objectStore(STORE_PEERS).getAll());
  } catch {
    return [];
  }
}

export async function savePairedPeerToIdb(peer: PairedPeerRecord): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE_PEERS, 'readwrite');
    tx.objectStore(STORE_PEERS).put(peer);
  } catch {
    // ignore
  }
}

export async function revokePairedPeerInIdb(
  deviceId: string,
  unreachable = false
): Promise<PairedPeerRecord | null> {
  const db = await openVaultDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE_PEERS, 'readwrite');
    const store = tx.objectStore(STORE_PEERS);
    const existing = await idbReq<PairedPeerRecord | undefined>(store.get(deviceId));
    if (!existing) return null;
    const updated: PairedPeerRecord = {
      ...existing,
      status: 'revoked',
      revocationPendingSync: unreachable,
    };
    store.put(updated);
    return updated;
  } catch {
    return null;
  }
}

export async function getStorageHealthMetrics(): Promise<StorageHealthMetrics> {
  const db = await openVaultDb();
  let idbKeyCount = 0;
  let idbAutoSnapshots = 0;
  let pairedPeersCount = 0;
  let localFingerprint: string | null = null;

  if (db) {
    try {
      const tx = db.transaction(
        [STORE_KV, STORE_SNAPSHOTS, STORE_PEERS, STORE_IDENTITY],
        'readonly'
      );
      idbKeyCount = await idbReq<number>(tx.objectStore(STORE_KV).count());
      idbAutoSnapshots = await idbReq<number>(tx.objectStore(STORE_SNAPSHOTS).count());
      const peers = await idbReq<PairedPeerRecord[]>(tx.objectStore(STORE_PEERS).getAll());
      pairedPeersCount = peers.filter((p) => p.status === 'paired').length;
      const ident = await idbReq<StoredMeshIdentity | undefined>(
        tx.objectStore(STORE_IDENTITY).get('primary')
      );
      localFingerprint = ident?.fingerprint ?? null;
    } catch {
      // ignore
    }
  }

  let quotaUsedMb: number | null = null;
  let quotaTotalMb: number | null = null;
  let quotaPct: number | null = null;
  let persistentGranted = false;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
          quotaUsedMb = Number((est.usage / (1024 * 1024)).toFixed(2));
          quotaTotalMb = Number((est.quota / (1024 * 1024)).toFixed(0));
          quotaPct = Number(((est.usage / est.quota) * 100).toFixed(2));
        }
      }
      if (navigator.storage.persisted) {
        persistentGranted = await navigator.storage.persisted();
      }
    } catch {
      // ignore
    }
  }

  return {
    idbAvailable: Boolean(db),
    idbKeyCount,
    idbAutoSnapshots,
    pairedPeersCount,
    localFingerprint,
    quotaUsedMb,
    quotaTotalMb,
    quotaPct,
    persistentGranted,
  };
}

export interface MeshDeltaPacket {
  type: 'PING' | 'STATE_DELTA' | 'HEALTH_PING' | 'HEALTH_ACK' | 'REVOKE_PEER';
  fromDeviceId?: string;
  fromName: string;
  storageKey?: string;
  payload?: unknown;
  targetDeviceId?: string;
  sentAt: string;
}

export function broadcastMeshPacket(packet: MeshDeltaPacket): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(MESH_CHANNEL_NAME);
    ch.postMessage(packet);
    ch.close();
  } catch {
    // ignore BroadcastChannel failures
  }
}

/* ============================================================================
 * LAN / NETWORK EXPRESS MESH RELAY CLIENT TRANSPORT
 * ============================================================================ */

const RELAY_SECRET_STORAGE_KEY = 'bh_mesh_relay_device_secret_v1';

export interface RelayEnqueuedEnvelope {
  messageId: string;
  fromDeviceId: string;
  fromName: string;
  targetDeviceId: string;
  relayViaDeviceId?: string;
  hopCount: number;
  nonce: string;
  type: MeshDeltaPacket['type'];
  storageKey?: string;
  payload?: unknown;
  sentAt: string;
  enqueuedAt: string;
}

export interface MeshRelayHealthStatus {
  ok: boolean;
  deviceCount: number;
  queuedMessagesCount: number;
  timestamp: string;
}

export function normalizeRelayBaseUrl(raw?: string): string {
  const trimmed = (raw || '/api/mesh').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api/mesh';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString().replace(/\/+$/, '');
    }
  } catch {
    // fallback below
  }
  return '/api/mesh';
}

export function getOrCreateDeviceRelaySecret(): string {
  if (typeof window === 'undefined') return 'server-fallback-secret-0000';
  try {
    const existing = window.localStorage.getItem(RELAY_SECRET_STORAGE_KEY);
    if (existing && existing.length >= 24) return existing;
    const bytes = new Uint8Array(24);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    const created = `sec_${bytesToBase64(bytes).replace(/[^a-zA-Z0-9]/g, '')}`;
    window.localStorage.setItem(RELAY_SECRET_STORAGE_KEY, created);
    return created;
  } catch {
    return `sec_${Date.now()}_${Math.random().toString(36).slice(2, 16)}`;
  }
}

function buildRandomNonce(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  }
  return `n_${Date.now()}_${bytesToBase64(bytes).replace(/[^a-zA-Z0-9]/g, '').slice(0, 14)}`;
}

export async function checkMeshRelayHealth(relayBaseUrl?: string): Promise<MeshRelayHealthStatus> {
  const base = normalizeRelayBaseUrl(relayBaseUrl);
  const resp = await fetch(`${base}/health`, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as MeshRelayHealthStatus;
}

export async function registerMeshRelayDevice(params: {
  relayBaseUrl?: string;
  deviceName: string;
}): Promise<{ ok: boolean; deviceId: string; registeredDevices: number }> {
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const identity = await ensureLocalMeshIdentity();
  const peers = await loadPairedPeersFromIdb();
  const deviceToken = getOrCreateDeviceRelaySecret();
  const pairedTokens = peers
    .filter((p) => p.status === 'paired')
    .flatMap((p) => [p.inboundToken, p.outboundToken])
    .filter((t) => Boolean(t && t.length >= 16));

  const resp = await fetch(`${base}/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${deviceToken}`,
    },
    body: JSON.stringify({
      deviceId: identity.deviceId,
      deviceName: params.deviceName,
      publicKeyB64: identity.publicKeyB64,
      fingerprint: identity.fingerprint,
      deviceToken,
      pairedTokens: Array.from(new Set(pairedTokens)),
    }),
    signal: AbortSignal.timeout(5000),
  });
  const data = (await resp.json()) as {
    ok?: boolean;
    error?: string;
    deviceId?: string;
    registeredDevices?: number;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || `Relay register failed (${resp.status})`);
  }
  return {
    ok: true,
    deviceId: data.deviceId ?? identity.deviceId,
    registeredDevices: data.registeredDevices ?? 1,
  };
}

export async function pushMeshRelayPacket(params: {
  relayBaseUrl?: string;
  fromDeviceId: string;
  fromName: string;
  targetDeviceId: string;
  bearerToken: string;
  relayViaDeviceId?: string;
  type: MeshDeltaPacket['type'];
  storageKey?: string;
  payload?: unknown;
}): Promise<{ ok: boolean; messageId: string }> {
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const resp = await fetch(`${base}/enqueue`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.bearerToken || getOrCreateDeviceRelaySecret()}`,
    },
    body: JSON.stringify({
      fromDeviceId: params.fromDeviceId,
      fromName: params.fromName,
      targetDeviceId: params.targetDeviceId,
      relayViaDeviceId: params.relayViaDeviceId,
      nonce: buildRandomNonce(),
      type: params.type,
      storageKey: params.storageKey,
      payload: params.payload,
      sentAt: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(5000),
  });
  const data = (await resp.json()) as { ok?: boolean; error?: string; messageId?: string };
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || `Relay enqueue failed (${resp.status})`);
  }
  return { ok: true, messageId: data.messageId ?? '' };
}

export async function pollMeshRelayInbox(params: {
  relayBaseUrl?: string;
  deviceId: string;
}): Promise<RelayEnqueuedEnvelope[]> {
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const deviceToken = getOrCreateDeviceRelaySecret();
  const resp = await fetch(
    `${base}/inbox?deviceId=${encodeURIComponent(params.deviceId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${deviceToken}` },
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!resp.ok) return [];
  const data = (await resp.json()) as { ok?: boolean; messages?: RelayEnqueuedEnvelope[] };
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function ackMeshRelayMessages(params: {
  relayBaseUrl?: string;
  deviceId: string;
  messageIds: string[];
}): Promise<number> {
  if (params.messageIds.length === 0) return 0;
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const deviceToken = getOrCreateDeviceRelaySecret();
  const resp = await fetch(`${base}/ack`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${deviceToken}`,
    },
    body: JSON.stringify({
      deviceId: params.deviceId,
      messageIds: params.messageIds,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) return 0;
  const data = (await resp.json()) as { ackedCount?: number };
  return data.ackedCount ?? 0;
}

export async function fetchMeshRelayAcks(params: {
  relayBaseUrl?: string;
  deviceId: string;
  consume?: boolean;
}): Promise<Array<{ messageId: string; ackedByDeviceId: string; ackedAt: string }>> {
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const deviceToken = getOrCreateDeviceRelaySecret();
  const resp = await fetch(
    `${base}/acks?deviceId=${encodeURIComponent(params.deviceId)}&consume=${params.consume ? '1' : '0'}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${deviceToken}` },
      signal: AbortSignal.timeout(4000),
    }
  );
  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    acks?: Array<{ messageId: string; ackedByDeviceId: string; ackedAt: string }>;
  };
  return Array.isArray(data.acks) ? data.acks : [];
}

export async function revokeMeshRelayPeer(params: {
  relayBaseUrl?: string;
  deviceId: string;
  targetDeviceId: string;
  pairedToken?: string;
}): Promise<boolean> {
  const base = normalizeRelayBaseUrl(params.relayBaseUrl);
  const deviceToken = getOrCreateDeviceRelaySecret();
  try {
    const resp = await fetch(`${base}/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deviceToken}`,
      },
      body: JSON.stringify({
        deviceId: params.deviceId,
        targetDeviceId: params.targetDeviceId,
        pairedToken: params.pairedToken,
      }),
      signal: AbortSignal.timeout(4000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

