import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { atomicStoreMessage, readSpoolMessages } from './spool-store.mjs';
import { runRelayPass } from './relay-worker.mjs';
import { validateRelayOperatorDelivery } from './relay-admission.mjs';

const devices = ['device-A','device-B','device-C'];
const secret = 'three-device-relay-secret-'.padEnd(40,'x');
const targets = {
  'device-C': {baseUrl:'https://device-c.invalid',operatorToken:secret},
  'device-A': {baseUrl:'https://device-a.invalid',operatorToken:secret},
};

function envelope(origin,via,target,format='hesab-sync-encrypted') {
  return {
    format:'hesab-mesh-relay-v1',originDeviceId:origin,viaDeviceId:via,
    targetDeviceId:target,hopCount:1,maxHops:2,
    payload:{format,ciphertext:'opaque-end-to-end-payload'},
  };
}

function storeOriginMessage(mailbox,origin,via,target,id,format) {
  mkdirSync(mailbox,{recursive:true});
  const cipher=JSON.stringify(envelope(origin,via,target,format));
  const body=JSON.stringify({to:via,id,ciphertext:cipher});
  atomicStoreMessage(mailbox,id+'.json',JSON.stringify({
    to:via,id,senderDeviceId:origin,ciphertext:cipher,
    relayForward:{body,timestamp:String(Date.now()),nonce:'origin-nonce-123456',signature:'origin-signature'},
  }));
  return body;
}

function makeTargetFetch(targetId,mailboxFor) {
  return async (url,options) => {
    assert.equal(url,'https://'+targetId.toLowerCase()+'.invalid/enqueue');
    assert.equal(options.headers.Authorization,'Bearer '+secret);
    const accepted=validateRelayOperatorDelivery({
      localDeviceId:targetId,
      relayOperatorId:options.headers['X-Mesh-Relay-Operator'],
      originDeviceId:options.headers['X-Mesh-Origin-Device'],
      originVerified:options.headers['X-Mesh-Origin-Verified'],
      rawBody:options.body,
    });
    const destination=mailboxFor(targetId);
    mkdirSync(destination,{recursive:true});
    const result=atomicStoreMessage(destination,accepted.id+'.json',JSON.stringify(accepted));
    assert.notEqual(result,'conflict');
    return {ok:true,status:200,json:async()=>({relayed:true,duplicate:result==='duplicate'})};
  };
}

test('three-device A-B-C relay and C-B-A acknowledgement survive worker restart and deduplicate',async t=>{
  const root=mkdtempSync(join(tmpdir(),'hesab-three-device-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const mailbox=id=>join(root,id);
  const retry=join(root,'.relay-retry');
  mkdirSync(retry,{recursive:true});
  for(const id of devices) mkdirSync(mailbox(id),{recursive:true});

  // A -> B -> C: intermediary B stores the original signed envelope before forwarding.
  storeOriginMessage(mailbox('device-B'),'device-A','device-B','device-C','sync-001','hesab-sync-encrypted');
  const forward=await runRelayPass({
    directory:mailbox('device-B'),stateDirectory:retry,localDeviceId:'device-B',
    targets:{'device-C':targets['device-C']},
    fetchImpl:makeTargetFetch('device-C',mailbox),
  });
  assert.equal(forward.forwarded,1);
  assert.equal(readSpoolMessages(mailbox('device-C')).length,1);
  assert.equal(readSpoolMessages(mailbox('device-B')).length,0);

  // Simulate process restart and duplicate target confirmation: pre-store the identical immutable ID at C.
  const duplicateCipher=JSON.stringify(envelope('device-A','device-B','device-C'));
  atomicStoreMessage(mailbox('device-C'),'sync-dup.json',JSON.stringify({
    to:'device-C',id:'sync-dup',senderDeviceId:'device-B',ciphertext:duplicateCipher,
  }));
  const duplicateBody=JSON.stringify({
    to:'device-B',id:'sync-dup',ciphertext:duplicateCipher,
  });
  atomicStoreMessage(mailbox('device-B'),'sync-dup.json',JSON.stringify({
    to:'device-B',id:'sync-dup',senderDeviceId:'device-A',
    ciphertext:JSON.stringify(envelope('device-A','device-B','device-C')),
    relayForward:{body:duplicateBody,timestamp:String(Date.now()),nonce:'nonce-duplicate-1',signature:'sig'},
  }));
  const afterRestart=await runRelayPass({
    directory:mailbox('device-B'),stateDirectory:retry,localDeviceId:'device-B',
    targets:{'device-C':targets['device-C']},
    fetchImpl:makeTargetFetch('device-C',mailbox),
  });
  assert.equal(afterRestart.forwarded,1);
  assert.equal(readSpoolMessages(mailbox('device-C')).filter(x=>x.id==='sync-dup').length,1);

  // C -> B -> A: encrypted ACK follows the reverse one-intermediary route.
  storeOriginMessage(mailbox('device-B'),'device-C','device-B','device-A','ack-001','hesab-sync-ack-encrypted');
  const ack=await runRelayPass({
    directory:mailbox('device-B'),stateDirectory:retry,localDeviceId:'device-B',
    targets:{'device-A':targets['device-A']},
    fetchImpl:makeTargetFetch('device-A',mailbox),
  });
  assert.equal(ack.forwarded,1);
  const receivedAck=readSpoolMessages(mailbox('device-A'));
  assert.equal(receivedAck.length,1);
  assert.equal(JSON.parse(receivedAck[0].ciphertext).payload.format,'hesab-sync-ack-encrypted');
  assert.equal(readdirSync(retry).length,0);
});
