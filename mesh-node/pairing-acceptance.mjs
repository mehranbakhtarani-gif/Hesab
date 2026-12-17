import { validatePairingResponse } from './pairing-handshake.mjs';
import { installPeerCredentials, readPeerRegistry } from './peer-registry.mjs';

/**
 * Execute the final local acceptance transaction after an authenticated operator
 * explicitly approves the responder fingerprint. The peer registry stores the
 * invitation ID with the credentials so a retry can resume after a lost response.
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

  const current = readPeerRegistry(registryPath);
  const existing = current.peers[credentials.deviceId];
  if (existing) {
    if (existing.publicKeySpki !== credentials.publicKeySpki ||
        existing.pairingInvitationId !== credentials.invitationId) {
      throw new Error('Peer already has different credentials; revoke or rotate it explicitly before pairing again');
    }
    // A previous accept may have committed the registry before the HTTP response
    // was lost. Reuse its token; a consumed challenge is expected on this path.
    consumeChallenge(credentials.invitationId, credentials.expiresAt, now);
    return Object.freeze({
      deviceId: credentials.deviceId,
      fingerprint: credentials.fingerprint,
      token: existing.token,
      registry: current,
      resumed: true,
    });
  }

  if (typeof consumeChallenge.isConsumed === 'function' &&
      consumeChallenge.isConsumed(credentials.invitationId, credentials.expiresAt, now)) {
    throw new Error('Pairing invitation was already consumed without a matching installed peer');
  }

  const registry = installPeerCredentials(registryPath, credentials.deviceId, {
    token: credentials.token,
    publicKeySpki: credentials.publicKeySpki,
    pairingInvitationId: credentials.invitationId,
  });
  if (!consumeChallenge(credentials.invitationId, credentials.expiresAt, now)) {
    throw new Error('Pairing invitation was consumed concurrently; inspect the peer registry before retrying');
  }
  return Object.freeze({
    deviceId: credentials.deviceId,
    fingerprint: credentials.fingerprint,
    token: credentials.token,
    registry,
  });
}
