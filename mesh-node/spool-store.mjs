import {
  closeSync, existsSync, fsyncSync, linkSync, mkdirSync, openSync,
  readFileSync, readdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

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
