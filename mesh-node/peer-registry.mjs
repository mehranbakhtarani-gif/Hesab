import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID, createPublicKey } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';

function validateRegistry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.version !== 1 || !value.peers || typeof value.peers !== 'object' || Array.isArray(value.peers)) {
    throw new Error('Invalid peer registry document');
  }
  const peers = {};
  for (const [deviceId, peer] of Object.entries(value.peers)) {
    if (!isValidDeviceId(deviceId) || !peer || typeof peer !== 'object' || Array.isArray(peer) ||
        typeof peer.token !== 'string' || peer.token.length < 32 ||
        typeof peer.publicKeySpki !== 'string' || peer.publicKeySpki.length > 2048 ||
        (peer.pairingInvitationId !== undefined && (typeof peer.pairingInvitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(peer.pairingInvitationId)))) {
      throw new Error('Invalid peer registry entry');
    }
    let key;
    try {
      key = createPublicKey({key:Buffer.from(peer.publicKeySpki,'base64'),format:'der',type:'spki'});
    } catch {
      throw new Error('Invalid Ed25519 public key for ' + deviceId);
    }
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Peer key must be Ed25519: ' + deviceId);
    peers[deviceId] = Object.freeze({token:peer.token,publicKeySpki:peer.publicKeySpki,
      ...(peer.pairingInvitationId ? {pairingInvitationId:peer.pairingInvitationId} : {})});
  }
  return Object.freeze({version:1,peers:Object.freeze(peers)});
}

function syncDirectory(directory) {
  const fd = openSync(directory,'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export function readPeerRegistry(path) {
  if (!existsSync(path)) return Object.freeze({version:1,peers:Object.freeze({})});
  let parsed;
  try { parsed = JSON.parse(readFileSync(path,'utf8')); }
  catch { throw new Error('Peer registry is unreadable; refusing to start with partial credentials'); }
  return validateRegistry(parsed);
}

/** Atomically replace one peer's token and Ed25519 key as a single durable registry transaction. */
export function installPeerCredentials(path, deviceId, {token,publicKeySpki}) {
  if (!isValidDeviceId(deviceId)) throw new Error('Invalid peer device ID');
  const current = readPeerRegistry(path);
  const pairingInvitationId = arguments[2]?.pairingInvitationId;
  const next = validateRegistry({version:1,peers:{...current.peers,[deviceId]:{token,publicKeySpki,...(pairingInvitationId ? {pairingInvitationId} : {})}}});
  persist(path,next);
  return next;
}

/** Atomically revoke both credentials for a peer; repeated revocation is harmless. */
export function revokePeerCredentials(path, deviceId) {
  if (!isValidDeviceId(deviceId)) throw new Error('Invalid peer device ID');
  const current = readPeerRegistry(path);
  if (!Object.hasOwn(current.peers,deviceId)) return current;
  const peers = {...current.peers};
  delete peers[deviceId];
  const next = validateRegistry({version:1,peers});
  persist(path,next);
  return next;
}

function persist(path, registry) {
  const directory = dirname(path);
  mkdirSync(directory,{recursive:true,mode:0o700});
  const temporary = join(directory,'.tmp-peer-registry-' + randomUUID());
  let fd;
  try {
    fd = openSync(temporary,'wx',0o600);
    writeFileSync(fd,JSON.stringify(registry),'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(temporary,path);
    syncDirectory(directory);
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
