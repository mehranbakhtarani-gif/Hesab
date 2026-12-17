import { openHesabDatabase } from './db';

const META_KEY = 'mesh.ed25519.identity.v1';
const encoder = new TextEncoder();

export type MeshRequestSigner = (method: string, path: string, body: string) => Promise<Record<string, string>>;
export type MeshSigningIdentity = { deviceId: string; publicKeySpki: string; signRequest: MeshRequestSigner };

type StoredIdentity = { version: 1; deviceId: string; privateKey: CryptoKey; publicKeySpki: string };

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function getOrCreateMeshSigningIdentity(deviceId: string): Promise<MeshSigningIdentity> {
  if (!deviceId.trim()) throw new Error('شناسه دستگاه برای هویت رمزنگاری‌شده الزامی است.');
  if (!globalThis.crypto?.subtle) throw new Error('WebCrypto در این مرورگر در دسترس نیست.');
  const db = await openHesabDatabase();
  const existing = await db.workspaceMeta.get(META_KEY);
  let stored = existing?.value as StoredIdentity | undefined;
  if (!stored || stored.version !== 1 || stored.deviceId !== deviceId ||
      !stored.privateKey || stored.privateKey.type !== 'private' || stored.privateKey.algorithm.name !== 'Ed25519') {
    const generated = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const publicDer = await crypto.subtle.exportKey('spki', generated.publicKey);
    const privateDer = await crypto.subtle.exportKey('pkcs8', generated.privateKey);
    const privateKey = await crypto.subtle.importKey('pkcs8', privateDer, { name: 'Ed25519' }, false, ['sign']);
    stored = { version: 1, deviceId, privateKey, publicKeySpki: toBase64(publicDer) };
    await db.workspaceMeta.put({ key: META_KEY, value: stored, updatedAt: new Date().toISOString() });
  }
  const privateKey = stored.privateKey;
  const publicKeySpki = stored.publicKeySpki;
  const signRequest: MeshRequestSigner = async (method, path, body) => {
    const timestamp = String(Date.now());
    const nonce = crypto.randomUUID();
    const bodyHash = toHex(await crypto.subtle.digest('SHA-256', encoder.encode(body)));
    const canonical = [method.toUpperCase(), path, timestamp, nonce, bodyHash].join('\n');
    const signature = await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, encoder.encode(canonical));
    return {
      'X-Mesh-Device': deviceId,
      'X-Mesh-Timestamp': timestamp,
      'X-Mesh-Nonce': nonce,
      'X-Mesh-Signature': toBase64(signature),
    };
  };
  return { deviceId, publicKeySpki, signRequest };
}

export async function rotateMeshSigningIdentity(deviceId: string): Promise<MeshSigningIdentity> {
  if (!deviceId.trim() || !globalThis.crypto?.subtle) throw new Error('هویت رمزنگاری‌شده دستگاه در این محیط در دسترس نیست.');
  const generated = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const publicDer = await crypto.subtle.exportKey('spki', generated.publicKey);
  const privateDer = await crypto.subtle.exportKey('pkcs8', generated.privateKey);
  const privateKey = await crypto.subtle.importKey('pkcs8', privateDer, { name: 'Ed25519' }, false, ['sign']);
  const stored: StoredIdentity = { version:1, deviceId, privateKey, publicKeySpki:toBase64(publicDer) };
  const db = await openHesabDatabase();
  await db.workspaceMeta.put({key:META_KEY,value:stored,updatedAt:new Date().toISOString()});
  return getOrCreateMeshSigningIdentity(deviceId);
}

export async function fingerprintMeshPublicKey(publicKeySpki: string): Promise<string> {
  const binary = atob(publicKeySpki);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const hex = Array.from(digest.slice(0,12), (byte) => byte.toString(16).padStart(2,'0').toUpperCase()).join('');
  return hex.match(/.{1,4}/g)?.join('-') ?? hex;
}
