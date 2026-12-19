import {
  closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync,
  readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const MESSAGE_FILE = /^[a-zA-Z0-9_-]{1,80}\.json$/;

function syncDirectory(directory) {
  const fd = openSync(directory, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export function atomicStoreMessage(directory, fileName, serialized) {
  if (!MESSAGE_FILE.test(fileName)) throw new Error('Invalid spool filename');
  mkdirSync(directory, {recursive:true, mode:0o700});
  const destination = join(directory, fileName);
  const temporary = join(directory, '.tmp-' + randomUUID());
  let fd;
  try {
    fd = openSync(temporary, 'wx', 0o600);
    writeFileSync(fd, serialized, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    try {
      linkSync(temporary, destination);
      syncDirectory(directory);
      return 'created';
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      return readFileSync(destination, 'utf8') === serialized ? 'duplicate' : 'conflict';
    }
  } finally {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    syncDirectory(directory);
  }
}

export function readSpoolMessages(directory, limit = 100) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter(name => MESSAGE_FILE.test(name)).sort().slice(0, limit).map(name => {
    const value = JSON.parse(readFileSync(join(directory, name), 'utf8'));
    if (!value || typeof value !== 'object' || typeof value.id !== 'string' ||
        typeof value.to !== 'string' || typeof value.senderDeviceId !== 'string' ||
        typeof value.ciphertext !== 'string') throw new Error('Corrupt spool message: ' + name);
    return value;
  });
}

/** Remove only expired mailbox records; disabled unless an operator configures a positive retention window. */
export function compactSpoolMessages(directory, {retentionMs, maxMessages = Infinity, now = Date.now()} = {}) {
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(retentionMs) || retentionMs <= 0 ||
      !(maxMessages === Infinity || (Number.isSafeInteger(maxMessages) && maxMessages > 0))) {
    throw new Error('Invalid spool retention configuration');
  }
  if (!existsSync(directory)) return {removed:0,remaining:0};
  const entries = readdirSync(directory).filter(name => MESSAGE_FILE.test(name)).map(name => {
    const path = join(directory,name);
    const info = statSync(path);
    return {name,path,mtimeMs:info.mtimeMs,isFile:info.isFile()};
  }).filter(item => item.isFile).sort((a,b) => a.mtimeMs - b.mtimeMs || a.name.localeCompare(b.name));
  const expired = new Set(entries.filter(item => now - item.mtimeMs >= retentionMs).map(item => item.name));
  let remaining = entries.filter(item => !expired.has(item.name));
  const excess = Math.max(0,remaining.length - maxMessages);
  for (const item of remaining.slice(0,excess)) expired.add(item.name);
  let removed = 0;
  for (const item of entries) {
    if (!expired.has(item.name)) continue;
    unlinkSync(item.path);
    removed++;
  }
  if (removed) syncDirectory(directory);
  return {removed,remaining:entries.length-removed};
}

export function getSpoolUsage(directory) {
  if (!existsSync(directory)) return {messages:0,bytes:0};
  let messages = 0, bytes = 0;
  for (const name of readdirSync(directory)) {
    if (!MESSAGE_FILE.test(name)) continue;
    const info = statSync(join(directory, name));
    if (info.isFile()) { messages++; bytes += info.size; }
  }
  return {messages,bytes};
}

export function removeSpoolMessage(directory, fileName) {
  if (!MESSAGE_FILE.test(fileName)) throw new Error('Invalid spool filename');
  const target = join(directory, fileName);
  try { unlinkSync(target); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  syncDirectory(directory);
}

export function createRateLimiter({limit = 120, windowMs = 60_000} = {}) {
  const events = new Map();
  return function allow(key, now = Date.now()) {
    const recent = (events.get(key) || []).filter(time => time > now - windowMs);
    if (recent.length >= limit) { events.set(key, recent); return false; }
    recent.push(now);
    events.set(key, recent);
    if (events.size > 10_000) {
      for (const [candidate, times] of events) {
        if (times.every(time => time <= now - windowMs)) events.delete(candidate);
      }
    }
    return true;
  };
}

export function positiveInteger(value, fallback, maximum) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : fallback;
}

/** Persist accepted nonces across process restarts; fail closed when the replay store is full or unavailable. */
export function createPersistentReplayGuard(directory, {ttlMs = 10 * 60 * 1000, maxEntries = 100_000, cleanupIntervalMs = 60_000} = {}) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  let lastCleanup = 0;
  function cleanup(now, force = false) {
    if (!force && now - lastCleanup < cleanupIntervalMs) return;
    let changed = false;
    for (const name of readdirSync(directory)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const path = join(directory,name);
      try {
        const value = JSON.parse(readFileSync(path,'utf8'));
        if (!Number.isSafeInteger(value.receivedAt) || value.receivedAt <= now - ttlMs) {
          unlinkSync(path);
          changed = true;
        }
      } catch {
        unlinkSync(path);
        changed = true;
      }
    }
    if (changed) syncDirectory(directory);
    lastCleanup = now;
  }
  return function accept(deviceId, nonce, _timestamp, now = Date.now()) {
    if (typeof deviceId !== 'string' || typeof nonce !== 'string') return false;
    cleanup(now);
    let names = readdirSync(directory).filter(name => /^[a-f0-9]{64}\.json$/.test(name));
    if (names.length >= maxEntries) {
      cleanup(now,true);
      names = readdirSync(directory).filter(name => /^[a-f0-9]{64}\.json$/.test(name));
      if (names.length >= maxEntries) throw new Error('Persistent replay store capacity reached');
    }
    const name = createHash('sha256').update(deviceId + ':' + nonce).digest('hex') + '.json';
    const path = join(directory,name);
    let fd;
    try {
      fd = openSync(path,'wx',0o600);
      writeFileSync(fd,JSON.stringify({deviceId,receivedAt:now}),'utf8');
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      syncDirectory(directory);
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };
}

/** Remove incomplete atomic-write staging files left by an interrupted process. */
export function cleanupOrphanTempFiles(rootDirectory) {
  if (!existsSync(rootDirectory)) return 0;
  let removed = 0;
  for (const entry of readdirSync(rootDirectory,{withFileTypes:true})) {
    if (!entry.isDirectory() || entry.name === '.replay') continue;
    const directory = join(rootDirectory,entry.name);
    let changed = false;
    for (const child of readdirSync(directory,{withFileTypes:true})) {
      if (!child.isFile() || !child.name.startsWith('.tmp-')) continue;
      unlinkSync(join(directory,child.name));
      removed++;
      changed = true;
    }
    if (changed) syncDirectory(directory);
  }
  return removed;
}


/** Persist per-sender enqueue windows so restarts cannot reset the rate limit. */
export function createPersistentRateLimiter(directory, {limit = 120, windowMs = 60_000, maxSenders = 10_000} = {}) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  return function allow(key, now = Date.now()) {
    if (typeof key !== 'string' || !key || !Number.isSafeInteger(now)) return false;
    const name = 'rate-' + createHash('sha256').update(key).digest('hex') + '.json';
    const target = join(directory,name);
    let events = [];
    try {
      const state = JSON.parse(readFileSync(target,'utf8'));
      if (!Array.isArray(state.events) || state.events.some(value => !Number.isSafeInteger(value))) {
        throw new Error('Corrupt persistent rate-limit state');
      }
      events = state.events.filter(time => time > now - windowMs && time <= now);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (events.length >= limit) return false;
    if (!existsSync(target) && readdirSync(directory).filter(file => /^rate-[a-f0-9]{64}\.json$/.test(file)).length >= maxSenders) {
      throw new Error('Persistent rate-limit store capacity reached');
    }
    events.push(now);
    const temporary = join(directory,'.tmp-rate-' + randomUUID());
    let fd;
    try {
      fd = openSync(temporary,'wx',0o600);
      writeFileSync(fd,JSON.stringify({events}),'utf8');
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      renameSync(temporary,target);
      syncDirectory(directory);
      return true;
    } finally {
      if (fd !== undefined) closeSync(fd);
      try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  };
}


/** Persist one-time pairing challenge consumption; callers must verify the signed handshake before consuming. */
export function createPersistentPairingChallengeGuard(directory, {maxEntries = 50_000} = {}) {
  mkdirSync(directory,{recursive:true,mode:0o700});
  const fileFor = invitationId => join(directory,createHash('sha256').update(invitationId).digest('hex')+'.json');
  const consume = function(invitationId, expiresAt, now = Date.now()) {
    if (typeof invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationId) ||
        !Number.isSafeInteger(expiresAt) || !Number.isSafeInteger(now) || expiresAt <= now) return false;
    const target = fileFor(invitationId);
    const entries = readdirSync(directory).filter(file => /^[a-f0-9]{64}\.json$/.test(file));
    if (entries.length >= maxEntries) {
      for (const file of entries) {
        const path = join(directory,file);
        try {
          const state = JSON.parse(readFileSync(path,'utf8'));
          if (!Number.isSafeInteger(state.expiresAt) || state.expiresAt <= now) unlinkSync(path);
        } catch { unlinkSync(path); }
      }
      const remaining = readdirSync(directory).filter(file => /^[a-f0-9]{64}\.json$/.test(file));
      if (remaining.length >= maxEntries) throw new Error('Pairing challenge store capacity reached');
    }
    let fd;
    try {
      fd = openSync(target,'wx',0o600);
      writeFileSync(fd,JSON.stringify({expiresAt,consumedAt:now}),'utf8');
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      syncDirectory(directory);
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };
  consume.isConsumed = function(invitationId, expiresAt, now = Date.now()) {
    if (typeof invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(invitationId) ||
        !Number.isSafeInteger(expiresAt) || !Number.isSafeInteger(now)) return false;
    const target = fileFor(invitationId);
    if (!existsSync(target)) return false;
    let state;
    try { state = JSON.parse(readFileSync(target,'utf8')); }
    catch { throw new Error('Pairing challenge replay store is corrupt'); }
    return state.expiresAt === expiresAt && Number.isSafeInteger(state.consumedAt) && state.expiresAt > now;
  };
  return consume;
}
