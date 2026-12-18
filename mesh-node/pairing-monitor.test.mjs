import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPairingMonitor } from './pairing-monitor.mjs';

const endpoints={
  'device-B':{baseUrl:'https://node-b.example',operatorToken:'b'.repeat(48)},
  'device-C':{baseUrl:'https://node-c.example',operatorToken:'c'.repeat(48)},
};

test('background monitor persists reciprocal completion and can reload it after restart',async t=>{
  const root=mkdtempSync(join(tmpdir(),'hesab-pairing-monitor-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const stateFile=join(root,'.pairing-monitor','reciprocal.json');
  const monitor=createPairingMonitor({
    localDeviceId:'device-A',getPeerIds:()=>['device-A','device-B','device-C'],
    endpoints,stateFile,now:()=>123456,
    fetchImpl:async url=>({
      ok:true,status:200,
      json:async()=>({deviceId:url.includes('node-b')?'device-B':'device-C',peerDeviceIds:['device-A']}),
    }),
  });
  const result=await monitor.runOnce();
  assert.equal(result.complete,true);
  assert.equal(result.checkedAt,123456);
  assert.deepEqual(result.peers.map(peer=>peer.status),['reciprocal','reciprocal']);
  const restarted=createPairingMonitor({
    localDeviceId:'device-A',getPeerIds:()=>[],endpoints,stateFile,
  });
  assert.deepEqual(restarted.getState(),JSON.parse(readFileSync(stateFile,'utf8')));
});

test('monitor persists partial status for unavailable or non-reciprocal peers',async t=>{
  const root=mkdtempSync(join(tmpdir(),'hesab-pairing-monitor-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const monitor=createPairingMonitor({
    localDeviceId:'device-A',getPeerIds:()=>['device-A','device-B','device-C'],
    endpoints:{'device-B':endpoints['device-B']},
    stateFile:join(root,'state.json'),now:()=>99,
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({deviceId:'device-B',peerDeviceIds:[]})}),
  });
  const result=await monitor.runOnce();
  assert.equal(result.complete,false);
  assert.deepEqual(result.peers.map(peer=>peer.status),['reverse_direction_missing','missing_operator_endpoint']);
});
