/** Inspect whether each local peer has also installed this node in its own registry. */
export async function inspectReciprocalPairing({
  localDeviceId, localPeerIds, endpoints, fetchImpl = fetch, timeoutMs = 5_000,
}) {
  const targets = [...new Set(localPeerIds)].filter(deviceId => deviceId !== localDeviceId).sort();
  const peers = await Promise.all(targets.map(async deviceId => {
    const endpoint = endpoints[deviceId];
    if (!endpoint) return Object.freeze({deviceId,status:'missing_operator_endpoint'});
    try {
      const response = await fetchImpl(endpoint.baseUrl + '/pairing/status', {
        method:'GET',
        headers:{Authorization:'Bearer ' + endpoint.operatorToken},
        signal:AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return Object.freeze({deviceId,status:'remote_http_' + response.status});
      const payload = await response.json();
      if (payload?.deviceId !== deviceId || !Array.isArray(payload.peerDeviceIds)) {
        return Object.freeze({deviceId,status:'invalid_remote_status'});
      }
      return Object.freeze({
        deviceId,
        status:payload.peerDeviceIds.includes(localDeviceId) ? 'reciprocal' : 'reverse_direction_missing',
      });
    } catch {
      return Object.freeze({deviceId,status:'unreachable'});
    }
  }));
  return Object.freeze({
    complete:peers.every(peer => peer.status === 'reciprocal'),
    peers:Object.freeze(peers),
  });
}
