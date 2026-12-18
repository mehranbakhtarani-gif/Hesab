import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectReciprocalPairing } from './pairing-status.mjs';

const endpoints = {
  'device-B':{baseUrl:'https://node-b.example',operatorToken:'b'.repeat(48)},
  'device-C':{baseUrl:'https://node-c.example',operatorToken:'c'.repeat(48)},
};

test('reciprocal pairing is complete only when each remote registry contains this device', async () => {
  const result = await inspectReciprocalPairing({
    localDeviceId:'device-A',localPeerIds:['device-A','device-B','device-C'],endpoints,
    fetchImpl:async url => ({
      ok:true,status:200,
      json:async()=>({deviceId:url.includes('node-b')?'device-B':'device-C',peerDeviceIds:['device-A']}),
    }),
  });
  assert.equal(result.complete,true);
  assert.deepEqual(result.peers.map(peer=>peer.status),['reciprocal','reciprocal']);
});

test('missing reverse direction and missing operator endpoints remain visible as pending', async () => {
  const result = await inspectReciprocalPairing({
    localDeviceId:'device-A',localPeerIds:['device-A','device-B','device-C'],endpoints,
    fetchImpl:async url => ({
      ok:true,status:200,
      json:async()=>({deviceId:url.includes('node-b')?'device-B':'device-C',peerDeviceIds:[]}),
    }),
  });
  assert.equal(result.complete,false);
  assert.deepEqual(result.peers.map(peer=>peer.status),['reverse_direction_missing','reverse_direction_missing']);
  const missing = await inspectReciprocalPairing({
    localDeviceId:'device-A',localPeerIds:['device-B'],endpoints:{},
    fetchImpl:async()=>{throw new Error('must not call');},
  });
  assert.equal(missing.complete,false);
  assert.equal(missing.peers[0].status,'missing_operator_endpoint');
});

test('unreachable and malformed remote status are not treated as reciprocal', async () => {
  const unreachable = await inspectReciprocalPairing({
    localDeviceId:'device-A',localPeerIds:['device-B'],endpoints,
    fetchImpl:async()=>{throw new Error('offline');},
  });
  assert.equal(unreachable.peers[0].status,'unreachable');
  const malformed = await inspectReciprocalPairing({
    localDeviceId:'device-A',localPeerIds:['device-B'],endpoints,
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({deviceId:'wrong',peerDeviceIds:[]})}),
  });
  assert.equal(malformed.peers[0].status,'invalid_remote_status');
});
