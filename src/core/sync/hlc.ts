import { isValidSyncDeviceId, type HlcTimestamp, type SyncDeviceId } from './types';

export function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createHlc(deviceId: SyncDeviceId, nowMs: number = Date.now()): HlcTimestamp {
  return {
    physical: Math.max(0, Math.floor(nowMs)),
    counter: 0,
    deviceId,
  };
}

/**
 * Deterministic total order across all 3 devices:
 * 1. physical UTC milliseconds
 * 2. logical counter
 * 3. lexicographical deviceId tie-breaker
 */
export function compareHlc(a: HlcTimestamp, b: HlcTimestamp): number {
  if (a.physical !== b.physical) return a.physical - b.physical;
  if (a.counter !== b.counter) return a.counter - b.counter;
  if (a.deviceId === b.deviceId) return 0;
  return a.deviceId < b.deviceId ? -1 : 1;
}

export function encodeHlc(hlc: HlcTimestamp): string {
  const p = String(Math.max(0, Math.floor(hlc.physical))).padStart(15, '0');
  const c = String(Math.max(0, Math.floor(hlc.counter))).padStart(6, '0');
  return `${p}-${c}-${hlc.deviceId}`;
}

export function decodeHlc(encoded: string): HlcTimestamp | null {
  if (typeof encoded !== 'string') return null;
  const parts = encoded.split('-');
  if (parts.length < 3) return null;
  const physical = Number(parts[0]);
  const counter = Number(parts[1]);
  const deviceId = parts.slice(2).join('-');
  if (!Number.isFinite(physical) || !Number.isFinite(counter) || !isValidSyncDeviceId(deviceId)) {
    return null;
  }
  return {
    physical: Math.floor(physical),
    counter: Math.floor(counter),
    deviceId,
  };
}

export function tickHlc(
  current: HlcTimestamp | null | undefined,
  deviceId: SyncDeviceId,
  nowMs: number = Date.now()
): HlcTimestamp {
  const wall = Math.max(0, Math.floor(nowMs));
  if (!current) {
    return { physical: wall, counter: 0, deviceId };
  }
  if (wall > current.physical) {
    return { physical: wall, counter: 0, deviceId };
  }
  return { physical: current.physical, counter: current.counter + 1, deviceId };
}

export function receiveHlc(
  local: HlcTimestamp | null | undefined,
  remote: HlcTimestamp,
  localDeviceId: SyncDeviceId,
  nowMs: number = Date.now()
): HlcTimestamp {
  const wall = Math.max(0, Math.floor(nowMs));
  if (!local) {
    const nextPhys = Math.max(wall, remote.physical);
    const nextCounter = nextPhys === remote.physical ? remote.counter + 1 : 0;
    return { physical: nextPhys, counter: nextCounter, deviceId: localDeviceId };
  }
  const maxPhys = Math.max(wall, local.physical, remote.physical);
  if (maxPhys === local.physical && maxPhys === remote.physical) {
    return {
      physical: maxPhys,
      counter: Math.max(local.counter, remote.counter) + 1,
      deviceId: localDeviceId,
    };
  }
  if (maxPhys === local.physical) {
    return { physical: maxPhys, counter: local.counter + 1, deviceId: localDeviceId };
  }
  if (maxPhys === remote.physical) {
    return { physical: maxPhys, counter: remote.counter + 1, deviceId: localDeviceId };
  }
  return { physical: maxPhys, counter: 0, deviceId: localDeviceId };
}

export function isHlcAfter(candidate: HlcTimestamp, baseline: HlcTimestamp | null | undefined): boolean {
  if (!baseline) return true;
  return compareHlc(candidate, baseline) > 0;
}
