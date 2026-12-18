import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync,
  renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { readSpoolMessages, removeSpoolMessage } from './spool-store.mjs';

const RELAY_FORMAT = 'hesab-mesh-relay-v1';
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const isEncrypted = value => value && (value.format === 'hesab-sync-encrypted' || value.format === 'hesab-sync-ack-encrypted');

function persistState(directory, id, state) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const name = createHash('sha256').update(id).digest('hex') + '.json';
  const destination = join(directory,name);
  const temporary = join(directory,'.tmp-' + randomUUID());
  let fd;
  try {
    fd = openSync(temporary,'wx',0o600);
    writeFileSync(fd,JSON.stringify(state),'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(temporary,destination);
    const dir = openSync(directory,'r');
    try { fsyncSync(dir); } finally { closeSync(dir); }
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

function readState(directory,id) {
  const name = createHash('sha256').update(id).digest('hex') + '.json';
  try {
    const value = JSON.parse(readFileSync(join(directory,name),'utf8'));
    if (!value || !Number.isSafeInteger(value.attempts) || value.attempts < 0 ||
        !Number.isSafeInteger(value.nextRetryAt) || value.nextRetryAt < 0) {
      throw new Error('Invalid durable relay retry state');
    }
    return value;
  } catch (error) {
    if (error.code === 'ENOENT') return {attempts:0,nextRetryAt:0};
    throw error;
  }
}

function removeState(directory,id) {
  const name = createHash('sha256').update(id).digest('hex') + '.json';
  try { unlinkSync(join(directory,name)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existsSync(directory)) {
    const dir = openSync(directory,'r');
    try { fsyncSync(dir); } finally { closeSync(dir); }
  }
}

function parseRelay(message, localDeviceId) {
  if (!message || !isId(message.id) || message.to !== localDeviceId ||
      !isId(message.senderDeviceId) || typeof message.ciphertext !== 'string' ||
      !message.relayForward || typeof message.relayForward.body !== 'string' ||
      typeof message.relayForward.timestamp !== 'string' ||
      typeof message.relayForward.nonce !== 'string' ||
      typeof message.relayForward.signature !== 'string') return null;
  let envelope, signedBody;
  try {
    envelope = JSON.parse(message.ciphertext);
    signedBody = JSON.parse(message.relayForward.body);
  } catch { return null; }
  if (!envelope || envelope.format !== RELAY_FORMAT ||
      !isId(envelope.originDeviceId) || !isId(envelope.targetDeviceId) ||
      !isId(envelope.viaDeviceId) || envelope.originDeviceId !== message.senderDeviceId ||
      envelope.viaDeviceId !== localDeviceId || envelope.targetDeviceId === localDeviceId ||
      envelope.targetDeviceId === envelope.originDeviceId || envelope.hopCount !== 1 ||
      envelope.maxHops !== 2 || !isEncrypted(envelope.payload)) return null;
  if (!signedBody || signedBody.to !== localDeviceId || signedBody.id !== message.id ||
      signedBody.ciphertext !== message.ciphertext) return null;
  return envelope;
}

/**
 * Forward relay envelopes durably stored in this node's mailbox.
 * The receiving node accepts the relay only with this node's separate operator credential.
 */
export async function runRelayPass({
  directory, stateDirectory = join(directory,'.relay-retry'), localDeviceId,
  targets = {}, fetchImpl = fetch, now = Date.now(), timeoutMs = 5_000,
  retryBaseMs = 5_000, retryMaxMs = 15 * 60 * 1000, limit = 100,
}) {
  if (!isId(localDeviceId) || !Number.isSafeInteger(now) || !Number.isSafeInteger(timeoutMs) ||
      timeoutMs <= 0 || !Number.isSafeInteger(retryBaseMs) || retryBaseMs <= 0 ||
      !Number.isSafeInteger(retryMaxMs) || retryMaxMs < retryBaseMs ||
      !Number.isSafeInteger(limit) || limit <= 0) throw new Error('Invalid relay worker configuration');
  const messages = readSpoolMessages(directory,limit);
  let attempted = 0, forwarded = 0, deferred = 0, failed = 0;
  for (const message of messages) {
    let envelope;
    try { envelope = parseRelay(message,localDeviceId); }
    catch { failed++; continue; }
    if (!envelope) continue;
    const state = readState(stateDirectory,message.id);
    if (state.nextRetryAt > now) { deferred++; continue; }
    const target = targets[envelope.targetDeviceId];
    if (!target || typeof target.baseUrl !== 'string' || typeof target.operatorToken !== 'string') {
      const attempts = state.attempts + 1;
      const delay = Math.min(retryBaseMs * (2 ** Math.min(attempts - 1,20)),retryMaxMs);
      persistState(stateDirectory,message.id,{attempts,nextRetryAt:now + delay,lastError:'missing_target_configuration'});
      failed++;
      continue;
    }
    attempted++;
    try {
      const response = await fetchImpl(target.baseUrl.replace(/\/$/,'') + '/enqueue',{
        method:'POST',
        headers:{
          Authorization:'Bearer ' + target.operatorToken,
          'Content-Type':'application/json',
          'X-Mesh-Relay-Operator':localDeviceId,
          'X-Mesh-Origin-Device':envelope.originDeviceId,
          'X-Mesh-Origin-Timestamp':message.relayForward.timestamp,
          'X-Mesh-Origin-Nonce':message.relayForward.nonce,
          'X-Mesh-Origin-Signature':message.relayForward.signature,
          'X-Mesh-Origin-Verified':'1',
        },
        body:message.relayForward.body,
        signal:AbortSignal.timeout(timeoutMs),
        redirect:'error',
      });
      const payload = await response.json().catch(()=>null);
      if (!response.ok || payload?.relayed !== true) {
        throw new Error('remote_http_' + response.status);
      }
      removeSpoolMessage(directory,message.id + '.json');
      removeState(stateDirectory,message.id);
      forwarded++;
    } catch (error) {
      const attempts = state.attempts + 1;
      const delay = Math.min(retryBaseMs * (2 ** Math.min(attempts - 1,20)),retryMaxMs);
      persistState(stateDirectory,message.id,{
        attempts,nextRetryAt:now + delay,
        lastError:error instanceof Error ? error.message.slice(0,160) : 'relay_forward_failed',
      });
      failed++;
    }
  }
  return Object.freeze({attempted,forwarded,deferred,failed});
}

export function createRelayWorker(options,{intervalMs = 5_000,onError = () => {}} = {}) {
  let timer = null;
  let running = null;
  const runOnce = () => {
    if (running) return running;
    running = runRelayPass(options).catch(error => {
      onError(error);
      return {attempted:0,forwarded:0,deferred:0,failed:1};
    }).finally(()=>{running=null;});
    return running;
  };
  return Object.freeze({
    runOnce,
    start() {
      if (timer) return;
      void runOnce();
      timer = setInterval(()=>{void runOnce();},intervalMs);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  });
}
