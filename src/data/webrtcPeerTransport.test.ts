import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePeerSignal } from './webrtcPeerTransport';

const validSignal = {
  version: 1,
  kind: 'offer',
  sessionId: 'bh-12345678-1234-1234-1234-123456789012',
  fromDeviceId: 'device-manager-a',
  toDeviceId: 'device-manager-b',
  sdp: { type: 'offer', sdp: 'v=0\\r\\n' },
  createdAt: '2026-12-20T12:00:00.000Z',
};

test('parses a well-formed WebRTC offer', () => {
  const parsed = parsePeerSignal(JSON.stringify(validSignal));
  assert.equal(parsed.kind, 'offer');
  assert.equal(parsed.fromDeviceId, 'device-manager-a');
  assert.equal(parsed.toDeviceId, 'device-manager-b');
});

test('rejects malformed, oversized, and unsupported signaling payloads', () => {
  assert.throws(() => parsePeerSignal('{'), /ساختار/);
  assert.throws(() => parsePeerSignal('x'.repeat(100_000)), /بزرگ/);
  assert.throws(() => parsePeerSignal(JSON.stringify({ ...validSignal, version: 2 })), /نامعتبر/);
  assert.throws(() => parsePeerSignal(JSON.stringify({ ...validSignal, kind: 'candidate' })), /نامعتبر/);
});

test('rejects signaling without a valid timestamp or SDP', () => {
  assert.throws(() => parsePeerSignal(JSON.stringify({ ...validSignal, createdAt: 'not-a-date' })), /نامعتبر/);
  assert.throws(() => parsePeerSignal(JSON.stringify({ ...validSignal, sdp: null })), /نامعتبر/);
});
