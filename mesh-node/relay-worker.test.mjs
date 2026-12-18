import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runRelayPass } from './relay-worker.mjs';

const envelope = (origin='device-A',via='device-B',target='device-C') => ({
  format:'hesab-mesh-relay-v1',originDeviceId:origin,targetDeviceId:target,
  viaDeviceId:via,hopCount:1,maxHops:2,
  payload:{format:'hesab-sync-encrypted',ciphertext:'opaque-end-to-end-ciphertext'},
});
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'hesab-relay-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const mailbox=join(root,'device-B');
  mkdirSync(mailbox,{recursive:true});
  const body=JSON.stringify({to:'device-B',id:'message-1',ciphertext:JSON.stringify(envelope())});
  writeFileSync(join(mailbox,'message-1.json'),JSON.stringify({
    to:'device-B',id:'message-1',senderDeviceId:'device-A',
    ciphertext:JSON.stringify(envelope()),
    relayForward:{body,timestamp:String(Date.now()),nonce:'nonce-1234567890123456',signature:'signature'},
  }));
  return {root,mailbox,body};
}
const targets={'device-C':{baseUrl:'https://node-c.example',operatorToken:'c'.repeat(48)}};

test('relay worker forwards durable envelopes and removes local copy only after remote confirmation', async t=>{
  const f=fixture(t),calls=[];
  const result=await runRelayPass({
    directory:f.mailbox,localDeviceId:'device-B',targets,
    fetchImpl:async(url,options)=>{
      calls.push({url,options});
      return {ok:true,status:200,json:async()=>({relayed:true,duplicate:false})};
    },
  });
  assert.deepEqual(result,{attempted:1,forwarded:1,deferred:0,failed:0});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://node-c.example/enqueue');
  assert.equal(calls[0].options.headers['X-Mesh-Relay-Operator'],'device-B');
  assert.equal(calls[0].options.headers['X-Mesh-Origin-Verified'],'1');
  assert.equal(calls[0].options.headers.Authorization,'Bearer '+'c'.repeat(48));
  assert.equal(calls[0].options.body,f.body);
  assert.equal((await import('node:fs')).existsSync(join(f.mailbox,'message-1.json')),false);
});

test('failed relay attempts persist exponential backoff across worker restarts',async t=>{
  const f=fixture(t),stateDirectory=join(f.root,'.relay-state');
  const first=await runRelayPass({
    directory:f.mailbox,stateDirectory,localDeviceId:'device-B',targets,
    now:1_000,retryBaseMs:100,retryMaxMs:1_000,
    fetchImpl:async()=>{throw new Error('network down');},
  });
  assert.equal(first.failed,1);
  const stateFile=(await import('node:fs')).readdirSync(stateDirectory).find(name=>name.endsWith('.json'));
  const saved=JSON.parse(readFileSync(join(stateDirectory,stateFile),'utf8'));
  assert.equal(saved.attempts,1);
  assert.equal(saved.nextRetryAt,1_100);
  let calls=0;
  const early=await runRelayPass({
    directory:f.mailbox,stateDirectory,localDeviceId:'device-B',targets,now:1_099,
    fetchImpl:async()=>{calls++;throw new Error('should defer');},
  });
  assert.equal(early.deferred,1);
  assert.equal(calls,0);
  const retry=await runRelayPass({
    directory:f.mailbox,stateDirectory,localDeviceId:'device-B',targets,now:1_100,
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({relayed:true})}),
  });
  assert.equal(retry.forwarded,1);
});

test('unconfigured targets and invalid relay envelopes are not discarded',async t=>{
  const f=fixture(t);
  const missing=await runRelayPass({
    directory:f.mailbox,localDeviceId:'device-B',targets:{},now:10,
    retryBaseMs:100,retryMaxMs:100,
  });
  assert.equal(missing.failed,1);
  assert.equal((await import('node:fs')).existsSync(join(f.mailbox,'message-1.json')),true);
  const file=join(f.mailbox,'message-1.json');
  const value=JSON.parse(readFileSync(file,'utf8'));
  value.senderDeviceId='device-X';
  writeFileSync(file,JSON.stringify(value));
  const invalid=await runRelayPass({
    directory:f.mailbox,localDeviceId:'device-B',targets,
    fetchImpl:async()=>{throw new Error('must not forward');},
  });
  assert.equal(invalid.attempted,0);
  assert.equal((await import('node:fs')).existsSync(file),true);
});

test('remote duplicate confirmation is accepted as successful delivery',async t=>{
  const f=fixture(t);
  const result=await runRelayPass({
    directory:f.mailbox,localDeviceId:'device-B',targets,
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({relayed:true,duplicate:true})}),
  });
  assert.equal(result.forwarded,1);
});
