import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRelayOperatorDelivery } from './relay-admission.mjs';

const envelope={
  format:'hesab-mesh-relay-v1',originDeviceId:'device-A',
  targetDeviceId:'device-C',viaDeviceId:'device-B',
  hopCount:1,maxHops:2,payload:{format:'hesab-sync-encrypted',ciphertext:'opaque'},
};
const request=(changes={},bodyChanges={})=>{
  const relay={...envelope,...changes};
  return {
    localDeviceId:'device-C',relayOperatorId:'device-B',
    originDeviceId:'device-A',originVerified:'1',
    rawBody:JSON.stringify({to:'device-B',id:'message-1',ciphertext:JSON.stringify(relay),...bodyChanges}),
  };
};

test('accepts only a one-hop envelope from a configured intermediary to this node',()=>{
  assert.deepEqual(validateRelayOperatorDelivery(request()),{
    to:'device-C',id:'message-1',senderDeviceId:'device-B',
    ciphertext:JSON.stringify(envelope),
  });
});

test('rejects invalid origin attestation, intermediary identity and target binding',()=>{
  assert.throws(()=>validateRelayOperatorDelivery({...request(),originVerified:'0'}),/relay_attestation/);
  assert.throws(()=>validateRelayOperatorDelivery({...request(),originDeviceId:'device-X'}),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery(request({viaDeviceId:'device-X'})),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery(request({targetDeviceId:'device-X'})),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery(request({originDeviceId:'device-C'})),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery({...request(),originDeviceId:'device-C'}),/relay_attestation/);
});

test('rejects multi-hop, non-encrypted and oversized or misaddressed requests',()=>{
  assert.throws(()=>validateRelayOperatorDelivery(request({hopCount:2})),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery(request({payload:{format:'plaintext'}})),/relay_route/);
  assert.throws(()=>validateRelayOperatorDelivery(request({}, {to:'device-C'})),/relay_body/);
  assert.throws(()=>validateRelayOperatorDelivery({...request(),rawBody:'not-json'}),/json/);
  assert.throws(()=>validateRelayOperatorDelivery({...request(),rawBody:JSON.stringify({
    to:'device-B',id:'message-1',ciphertext:'x'.repeat(60_001),
  })}),/relay_body/);
});
