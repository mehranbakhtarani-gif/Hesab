import { createHash, createPublicKey, verify } from 'node:crypto';
import { isValidDeviceId } from './device-scope.mjs';
import { canonicalPeerRequest } from './peer-signatures.mjs';

/**
 * Validate the signed response to a public pairing challenge.
 * The caller must separately obtain explicit operator approval and consume the
 * invitation ID durably before installing the returned credentials.
 */
export function validatePairingResponse({
  rawBody, signature, timestamp, nonce, invitation, approvedFingerprint, now = Date.now(),
}) {
  if (typeof rawBody !== 'string' || Buffer.byteLength(rawBody) > 16_384 ||
      !invitation || typeof invitation !== 'object' ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(timestamp) ||
      Math.abs(now - timestamp) > 5 * 60 * 1000 ||
      typeof nonce !== 'string' || !/^[a-f0-9-]{16,80}$/i.test(nonce) ||
      typeof signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) {
    throw new Error('Invalid pairing request envelope');
  }

  let response;
  try { response = JSON.parse(rawBody); }
  catch { throw new Error('Invalid pairing response JSON'); }

  const fields = ['version','invitationId','inviterDeviceId','responderDeviceId','publicKeySpki','token','expiresAt'];
  if (!response || typeof response !== 'object' || Array.isArray(response) ||
      Object.keys(response).length !== fields.length || fields.some(field => !Object.hasOwn(response,field))) {
    throw new Error('Invalid pairing response fields');
  }
  if (response.version !== 1 || response.invitationId !== invitation.invitationId ||
      response.inviterDeviceId !== invitation.deviceId ||
      !isValidDeviceId(response.responderDeviceId) ||
      response.responderDeviceId === response.inviterDeviceId ||
      response.expiresAt !== invitation.expiresAt ||
      response.expiresAt <= now ||
      typeof response.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(response.token) ||
      typeof response.publicKeySpki !== 'string' || response.publicKeySpki.length > 2048) {
    throw new Error('Pairing response does not match the active invitation');
  }

  let publicKey;
  let der;
  try {
    der = Buffer.from(response.publicKeySpki,'base64');
    if (der.toString('base64') !== response.publicKeySpki) throw new Error('non-canonical key encoding');
    publicKey = createPublicKey({key:der,format:'der',type:'spki'});
  } catch {
    throw new Error('Invalid responder public key');
  }
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Responder key must be Ed25519');

  const fingerprint = createHash('sha256').update(der).digest('hex');
  if (typeof approvedFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(approvedFingerprint) ||
      fingerprint !== approvedFingerprint) {
    throw new Error('Responder fingerprint has not been approved out of band');
  }

  const signatureBytes = Buffer.from(signature,'base64');
  if (signatureBytes.length !== 64 || signatureBytes.toString('base64') !== signature) {
    throw new Error('Invalid pairing signature encoding');
  }
  const canonical = canonicalPeerRequest('POST','/pairing/accept',timestamp,nonce,rawBody);
  if (!verify(null,Buffer.from(canonical),publicKey,signatureBytes)) {
    throw new Error('Pairing response signature verification failed');
  }

  return Object.freeze({
    deviceId:response.responderDeviceId,
    token:response.token,
    publicKeySpki:response.publicKeySpki,
    fingerprint,
    invitationId:response.invitationId,
    expiresAt:response.expiresAt,
  });
}
