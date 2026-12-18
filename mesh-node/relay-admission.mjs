import { isValidDeviceId } from './device-scope.mjs';

/** Validate a relay forwarded by a separately authenticated intermediary operator. */
export function validateRelayOperatorDelivery({
  localDeviceId,relayOperatorId,originDeviceId,originVerified,rawBody,
}) {
  if (!isValidDeviceId(localDeviceId) || !isValidDeviceId(relayOperatorId) ||
      !isValidDeviceId(originDeviceId) || relayOperatorId === localDeviceId ||
      originDeviceId === localDeviceId || originDeviceId === relayOperatorId ||
      originVerified !== '1' || typeof rawBody !== 'string') {
    throw new Error('relay_attestation');
  }
  let data;
  try { data=JSON.parse(rawBody); } catch { throw new Error('json'); }
  if (!data || data.to !== relayOperatorId || !isValidDeviceId(data.id) ||
      typeof data.ciphertext !== 'string' || !data.ciphertext || data.ciphertext.length > 60_000) {
    throw new Error('relay_body');
  }
  let envelope;
  try { envelope=JSON.parse(data.ciphertext); } catch { throw new Error('relay_envelope'); }
  if (!envelope || envelope.format !== 'hesab-mesh-relay-v1' ||
      envelope.originDeviceId !== originDeviceId ||
      envelope.viaDeviceId !== relayOperatorId ||
      envelope.targetDeviceId !== localDeviceId ||
      envelope.hopCount !== 1 || envelope.maxHops !== 2 ||
      !envelope.payload ||
      !['hesab-sync-encrypted','hesab-sync-ack-encrypted'].includes(envelope.payload.format)) {
    throw new Error('relay_route');
  }
  return Object.freeze({
    to:localDeviceId,
    id:data.id,
    senderDeviceId:relayOperatorId,
    ciphertext:data.ciphertext,
  });
}
