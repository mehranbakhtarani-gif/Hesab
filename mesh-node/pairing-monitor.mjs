import { randomUUID } from 'node:crypto';
import {
  closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { inspectReciprocalPairing } from './pairing-status.mjs';

function persist(file,state) {
  const directory=dirname(file);
  mkdirSync(directory,{recursive:true,mode:0o700});
  const temporary=join(directory,'.tmp-'+randomUUID());
  let fd;
  try {
    fd=openSync(temporary,'wx',0o600);
    writeFileSync(fd,JSON.stringify(state),'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd=undefined;
    renameSync(temporary,file);
    const dir=openSync(directory,'r');
    try { fsyncSync(dir); } finally { closeSync(dir); }
  } finally {
    if(fd!==undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch(error) { if(error.code!=='ENOENT') throw error; }
  }
}

function readState(file) {
  try {
    const value=JSON.parse(readFileSync(file,'utf8'));
    if(!value || !Number.isSafeInteger(value.checkedAt) ||
       typeof value.complete!=='boolean' || !Array.isArray(value.peers)) return null;
    return value;
  } catch(error) {
    if(error.code==='ENOENT') return null;
    throw error;
  }
}

/** Server-side reciprocal pairing monitor; continues while the PWA is closed. */
export function createPairingMonitor({
  localDeviceId,getPeerIds,endpoints,stateFile,fetchImpl=fetch,
  now=Date.now,onError=()=>{},
},{intervalMs=60_000}={}) {
  if(typeof getPeerIds!=='function' || typeof stateFile!=='string' || !stateFile) {
    throw new Error('Invalid reciprocal pairing monitor configuration');
  }
  let timer=null;
  let running=null;
  const runOnce=()=>{
    if(running) return running;
    running=(async()=>{
      const result=await inspectReciprocalPairing({
        localDeviceId,localPeerIds:await getPeerIds(),endpoints,fetchImpl,
      });
      const state=Object.freeze({
        checkedAt:now(),
        complete:result.complete,
        peers:result.peers,
      });
      persist(stateFile,state);
      return state;
    })().catch(error=>{
      onError(error);
      throw error;
    }).finally(()=>{running=null;});
    return running;
  };
  return Object.freeze({
    runOnce,
    getState:()=>readState(stateFile),
    start(){
      if(timer) return;
      void runOnce().catch(()=>{});
      timer=setInterval(()=>{void runOnce().catch(()=>{});},intervalMs);
      timer.unref?.();
    },
    stop(){
      if(timer) clearInterval(timer);
      timer=null;
    },
  });
}
