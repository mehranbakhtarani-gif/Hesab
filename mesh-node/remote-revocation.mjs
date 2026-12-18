import { isValidDeviceId } from './device-scope.mjs';

export function parseRemoteAdminEndpoints(raw = '{}') {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error('MESH_REMOTE_ADMIN_ENDPOINTS must be valid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('MESH_REMOTE_ADMIN_ENDPOINTS must be an object keyed by peer device ID');
  }
  const endpoints = {};
  for (const [deviceId, value] of Object.entries(parsed)) {
    if (!isValidDeviceId(deviceId) || !value || typeof value !== 'object' ||
        typeof value.baseUrl !== 'string' || typeof value.operatorToken !== 'string' ||
        value.operatorToken.length < 32) {
      throw new Error('Invalid remote operator endpoint for ' + deviceId);
    }
    let url;
    try { url = new URL(value.baseUrl); } catch { throw new Error('Invalid remote operator URL for ' + deviceId); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('Remote operator endpoints must be HTTPS URLs without embedded credentials or query strings');
    }
    endpoints[deviceId] = Object.freeze({
      baseUrl:url.href.replace(/\/$/, ''),
      operatorToken:value.operatorToken,
    });
  }
  return Object.freeze(endpoints);
}

/** Propagate a local revocation to every remaining peer with a distinct operator credential. */
export async function propagatePeerRevocation({
  revokedDeviceId, localDeviceId, remainingPeerIds, endpoints,
  fetchImpl = fetch, timeoutMs = 5_000,
}) {
  const targets = [...new Set(remainingPeerIds)]
    .filter(deviceId => deviceId !== revokedDeviceId && deviceId !== localDeviceId)
    .sort();
  const results = await Promise.all(targets.map(async deviceId => {
    const endpoint = endpoints[deviceId];
    if (!endpoint) return Object.freeze({deviceId,status:'missing_operator_endpoint'});
    try {
      const response = await fetchImpl(endpoint.baseUrl + '/pairing/revoke', {
        method:'POST',
        headers:{
          Authorization:'Bearer ' + endpoint.operatorToken,
          'Content-Type':'application/json',
          'X-Mesh-Propagation-Only':'1',
        },
        body:JSON.stringify({deviceId:revokedDeviceId}),
        signal:AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return Object.freeze({deviceId,status:'remote_http_' + response.status});
      const payload = await response.json();
      return Object.freeze({
        deviceId,
        status:payload?.localRevoked === true ? 'revoked' : 'remote_confirmation_missing',
      });
    } catch {
      return Object.freeze({deviceId,status:'unreachable'});
    }
  }));
  return Object.freeze({
    complete:results.every(result => result.status === 'revoked'),
    results:Object.freeze(results),
  });
}
