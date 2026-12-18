import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRemoteAdminEndpoints, propagatePeerRevocation } from './remote-revocation.mjs';

const token = 'operator-secret-'.repeat(3);

test('remote operator endpoint parser requires HTTPS and a distinct strong operator token', () => {
  const parsed = parseRemoteAdminEndpoints(JSON.stringify({
    'device-C':{baseUrl:'https://node-c.example:8443',operatorToken:token},
  }));
  assert.equal(parsed['device-C'].baseUrl,'https://node-c.example:8443');
  assert.throws(() => parseRemoteAdminEndpoints(JSON.stringify({
    'device-C':{baseUrl:'http://node-c.example:8443',operatorToken:token},
  })),/HTTPS/);
  assert.throws(() => parseRemoteAdminEndpoints(JSON.stringify({
    'device-C':{baseUrl:'https://node-c.example:8443',operatorToken:'short'},
  })),/Invalid remote operator endpoint/);
});

test('revocation propagates only to remaining peers with separate operator credentials', async () => {
  const calls = [];
  const endpoints = parseRemoteAdminEndpoints(JSON.stringify({
    'device-B':{baseUrl:'https://node-b.example',operatorToken:token},
    'device-C':{baseUrl:'https://node-c.example',operatorToken:token},
  }));
  const result = await propagatePeerRevocation({
    revokedDeviceId:'device-B',
    localDeviceId:'device-A',
    remainingPeerIds:['device-A','device-B','device-C'],
    endpoints,
    fetchImpl:async (url,options) => {
      calls.push({url,options});
      return {ok:true,status:200,json:async()=>({localRevoked:true})};
    },
  });
  assert.equal(result.complete,true);
  assert.deepEqual(result.results,[{deviceId:'device-C',status:'revoked'}]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://node-c.example/pairing/revoke');
  assert.equal(calls[0].options.headers.Authorization,'Bearer ' + token);
  assert.equal(calls[0].options.headers['X-Mesh-Propagation-Only'],'1');
  assert.deepEqual(JSON.parse(calls[0].options.body),{deviceId:'device-B'});
});

test('missing or unreachable remote operator endpoints keep global revocation pending', async () => {
  const missing = await propagatePeerRevocation({
    revokedDeviceId:'device-B',localDeviceId:'device-A',remainingPeerIds:['device-C'],
    endpoints:{},fetchImpl:async()=>{throw new Error('must not call');},
  });
  assert.equal(missing.complete,false);
  assert.equal(missing.results[0].status,'missing_operator_endpoint');
  const unreachable = await propagatePeerRevocation({
    revokedDeviceId:'device-B',localDeviceId:'device-A',remainingPeerIds:['device-C'],
    endpoints:{'device-C':{baseUrl:'https://node-c.example',operatorToken:token}},
    fetchImpl:async()=>{throw new Error('offline');},
  });
  assert.equal(unreachable.complete,false);
  assert.equal(unreachable.results[0].status,'unreachable');
});
