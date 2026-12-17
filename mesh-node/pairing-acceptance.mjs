import { validatePairingResponse } from './pairing-handshake.mjs';
import { installPeerCredentials } from './peer-registry.mjs';

/**
 * Execute the final local acceptance transaction after an authenticated operator
 * explicitly approves the responder fingerprint. The challenge guard is consumed
 * before the atomic registry write; a failed write requires a fresh invitation.
 */
export function acceptPairingResponse({
  rawBody, signature, timestamp, nonce, invitation, approvedFingerprint,
  operatorApproved, registryPath, consumeChallenge, now = Date.now(),
}) {
  if (operatorApproved !== true) throw new Error('Explicit operator approval is required');
  if (typeof registryPath !== 'string' || !registryPath ||
      typeof consumeChallenge !== 'function') {
    throw new Error('Pairing acceptance storage is not configured');
  }

  const credentials = validatePairingResponse({
    rawBody, signature, timestamp, nonce, invitation, approvedFingerprint, now,
  });

  if (!consumeChallenge(credentials.invitationId, credentials.expiresAt, now)) {
    throw new Error('Pairing invitation was already consumed or is unavailable');
  }

  const registry = installPeerCredentials(registryPath, credentials.deviceId, {
    token: credentials.token,
    publicKeySpki: credentials.publicKeySpki,
  });
  return Object.freeze({
    deviceId: credentials.deviceId,
    fingerprint: credentials.fingerprint,
    token: credentials.token,
    registry,
  });
}
