import { createHash, createPublicKey, verify } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';

export function parsePeerPublicKeys(raw = '{}') {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error('MESH_PEER_PUBLIC_KEYS must be valid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('MESH_PEER_PUBLIC_KEYS must be a JSON object');
  const result = {};
  for (const [deviceId, encoded] of Object.entries(parsed)) {
    if (!isValidDeviceId(deviceId) || typeof encoded !== 'string' || encoded.length > 2048)
      throw new Error('Invalid peer public key entry');
    let key;
    try { key = createPublicKey({key:Buffer.from(encoded,'base64'),format:'der',type:'spki'}); }
    catch { throw new Error('Invalid Ed25519 public key for ' + deviceId); }
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Peer key must be Ed25519: ' + deviceId);
    result[deviceId] = key;
  }
  return Object.freeze(result);
}

export function canonicalPeerRequest(method, path, timestamp, nonce, body) {
  const bodyHash = createHash('sha256').update(body).digest('hex');
  return [String(method).toUpperCase(), path, String(timestamp), nonce, bodyHash].join('\\n');
}

export function verifyPeerSignature({deviceId, method, path, timestamp, nonce, body, signature}, peerKeys, now = Date.now()) {
  if (!isValidDeviceId(deviceId) || !peerKeys?.[deviceId]) return false;
  const time = Number(timestamp);
  if (!Number.isSafeInteger(time) || Math.abs(now - time) > 5 * 60 * 1000) return false;
  if (typeof nonce !== 'string' || !/^[a-f0-9-]{16,80}$/i.test(nonce)) return false;
  if (typeof signature !== 'string' || signature.length > 256) return false;
  let bytes;
  try { bytes = Buffer.from(signature, 'base64'); } catch { return false; }
  if (bytes.length !== 64) return false;
  const canonical = canonicalPeerRequest(method, path, time, nonce, body);
  return verify(null, Buffer.from(canonical), peerKeys[deviceId], bytes);
}

/** In-process replay guard. Timestamp validation still bounds replay after a process restart. */
export function createPeerReplayGuard({ttlMs = 5 * 60 * 1000, maxEntries = 20000} = {}) {
  const seen = new Map();
  return function accept(deviceId, nonce, timestamp, now = Date.now()) {
    for (const [key, expiresAt] of seen) {
      if (expiresAt <= now) seen.delete(key);
    }
    if (seen.size >= maxEntries) return false;
    const key = deviceId + ':' + nonce;
    if (seen.has(key)) return false;
    seen.set(key, Math.min(Number(timestamp) + ttlMs, now + ttlMs));
    return true;
  };
}
