import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';
import { readPeerRegistry } from './peer-registry.mjs';

const RECOVERY_WINDOW_MS = 24 * 60 * 60 * 1000;

function fileFor(directory, invitationId) {
  return join(directory, createHash('sha256').update(invitationId).digest('hex') + '.json');
}

function syncDirectory(directory) {
  const fd = openSync(directory, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function validateReceipt(value, now = Date.now()) {
  const fields = ['version', 'invitationId', 'deviceId', 'fingerprint', 'createdAt', 'expiresAt'];
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== fields.length || fields.some(field => !Object.hasOwn(value, field)) ||
      value.version !== 1 ||
      typeof value.invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.invitationId) ||
      !isValidDeviceId(value.deviceId) ||
      typeof value.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.fingerprint) ||
      !Number.isSafeInteger(value.createdAt) || !Number.isSafeInteger(value.expiresAt) ||
      !Number.isSafeInteger(now) || value.createdAt > now + 60_000 ||
      value.expiresAt <= now || value.expiresAt <= value.createdAt ||
      value.expiresAt - value.createdAt > RECOVERY_WINDOW_MS) {
    throw new Error('Invalid or expired pairing recovery receipt');
  }
  return Object.freeze({
    version: 1,
    invitationId: value.invitationId,
    deviceId: value.deviceId,
    fingerprint: value.fingerprint,
    createdAt: value.createdAt,
    expiresAt: value.expiresAt,
  });
}

/** Persist a token-handoff recovery receipt after the peer registry commit. */
export function savePairingRecoveryReceipt(directory, value, now = Date.now()) {
  const receipt = validateReceipt(value, now);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const target = fileFor(directory, receipt.invitationId);
  let fd;
  try {
    fd = openSync(target, 'wx', 0o600);
    writeFileSync(fd, JSON.stringify(receipt), 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    syncDirectory(directory);
    return receipt;
  } catch (error) {
    if (error.code === 'EEXIST') {
      const existing = readPairingRecoveryReceipt(directory, receipt.invitationId, now);
      if (existing && existing.deviceId === receipt.deviceId && existing.fingerprint === receipt.fingerprint) return existing;
      throw new Error('Pairing recovery receipt conflicts with an existing invitation');
    }
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Read a bounded, non-secret receipt; the bearer token is read from the live peer registry. */
export function readPairingRecoveryReceipt(directory, invitationId, now = Date.now()) {
  if (typeof invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationId) || !existsSync(directory)) return null;
  let value;
  try { value = JSON.parse(readFileSync(fileFor(directory, invitationId), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error('Pairing recovery receipt storage is corrupt');
  }
  try {
    const receipt = validateReceipt(value, now);
    return receipt.invitationId === invitationId ? receipt : null;
  } catch {
    return null;
  }
}

/** Prune expired receipts at startup; active peer credentials remain in the peer registry. */
export function prunePairingRecoveryReceipts(directory, now = Date.now()) {
  if (!existsSync(directory)) return 0;
  let removed = 0;
  for (const name of readdirSync(directory)) {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
    const path = join(directory, name);
    try {
      const value = JSON.parse(readFileSync(path, 'utf8'));
      if (!Number.isSafeInteger(value.expiresAt) || value.expiresAt <= now) {
        unlinkSync(path);
        removed += 1;
      }
    } catch {
      unlinkSync(path);
      removed += 1;
    }
  }
  if (removed) syncDirectory(directory);
  return removed;
}

/** Recover only the currently installed token bound to the exact accepted invitation and key. */
export function recoverPairingToken({directory, registryPath, invitationId, deviceId, fingerprint, now = Date.now()}) {
  const receipt = readPairingRecoveryReceipt(directory, invitationId, now);
  if (!receipt || receipt.deviceId !== deviceId || receipt.fingerprint !== fingerprint) {
    throw new Error('Pairing recovery receipt not found or does not match the approved identity');
  }
  const peer = readPeerRegistry(registryPath).peers[deviceId];
  if (!peer || peer.pairingInvitationId !== invitationId) {
    throw new Error('Pairing peer is revoked or no longer matches this invitation');
  }
  const currentFingerprint = createHash('sha256')
    .update(Buffer.from(peer.publicKeySpki, 'base64'))
    .digest('hex');
  if (currentFingerprint !== receipt.fingerprint) {
    throw new Error('Pairing recovery public-key fingerprint mismatch');
  }
  return Object.freeze({deviceId, token:peer.token, expiresAt:receipt.expiresAt});
}
