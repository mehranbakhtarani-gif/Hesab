import { createHash, timingSafeEqual } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';

export function parsePeerTokens(raw = '{}') {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error('MESH_PEER_TOKENS must be valid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('MESH_PEER_TOKENS must be a JSON object');
  const entries = Object.entries(parsed);
  for (const [deviceId, token] of entries) {
    if (!isValidDeviceId(deviceId) || typeof token !== 'string' || token.length < 32)
      throw new Error('Every peer token needs a valid device ID and at least 32 characters');
  }
  return Object.freeze(Object.fromEntries(entries));
}

export function isAuthorizedPeer(deviceId, authorization, peerTokens) {
  if (!isValidDeviceId(deviceId) || typeof authorization !== 'string') return false;
  const token = peerTokens?.[deviceId];
  if (typeof token !== 'string' || token.length < 32) return false;
  const digest = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization), digest('Bearer ' + token));
}

export function isAuthorizedHealthProbe(authorization, localToken, peerTokens) {
  if (typeof authorization !== 'string') return false;
  const digest = value => createHash('sha256').update(value).digest();
  if (timingSafeEqual(digest(authorization), digest('Bearer ' + localToken))) return true;
  return Object.values(peerTokens || {}).some(token =>
    typeof token === 'string' && timingSafeEqual(digest(authorization), digest('Bearer ' + token)));
}
