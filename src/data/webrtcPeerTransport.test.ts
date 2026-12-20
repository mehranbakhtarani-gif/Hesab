import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFragmentedPeerOperation, parsePeerSignal, splitPeerOperationPayload } from './webrtcPeerTransport';

const validSignal = {
  version: 1,
  kind: 'offer',
  sessionId: 'bh-12345678-1234-1234-1234-123456789012',
  fromDeviceId: 'device-manager-a',
  toDeviceId: 'device-manager-b',
  sdp: { type: 'offer', sdp: 'v=0\\r\\n' },
  createdAt: new Date().toISOString(),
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


test('keeps small P2P operations in a single transport frame', () => {
  const payload = JSON.stringify({ kind: 'OPERATION', operationId: 'op-1', packet: { type: 'PING' } });
  assert.deepEqual(splitPeerOperationPayload(payload), [payload]);
});

test('fragments large P2P operations into DataChannel-safe, lossless frames', () => {
  const payload = 'x'.repeat(700_000);
  const chunks = splitPeerOperationPayload(payload);
  assert.ok(chunks);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => new TextEncoder().encode(chunk).byteLength <= 10 * 1024));
  assert.equal(chunks.join(''), payload);
});

test('fragments Persian and emoji payloads by UTF-8 bytes without splitting code points', () => {
  const payload = 'حسابداری فارسی 😀 '.repeat(2_000);
  const chunks = splitPeerOperationPayload(payload);
  assert.ok(chunks);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => new TextEncoder().encode(chunk).byteLength <= 10 * 1024));
  assert.equal(chunks.join(''), payload);
});

test('rejects operations whose UTF-8 byte size exceeds the bounded reassembly limit', () => {
  const payload = '😀'.repeat(4 * 1024 * 1024 + 1);
  assert.ok(payload.length < 16 * 1024 * 1024);
  assert.equal(splitPeerOperationPayload(payload), null);
});


test('reassembles only a matching authenticated operation envelope', () => {
  const packet = { type: 'STATE_DELTA', fromDeviceId: 'device-manager-a', fromName: 'Manager', sentAt: new Date().toISOString() };
  const encoded = JSON.stringify({ kind: 'OPERATION', operationId: 'op-123', packet });
  assert.deepEqual(decodeFragmentedPeerOperation(encoded, 'op-123', 'device-manager-a'), packet);
  assert.equal(decodeFragmentedPeerOperation(encoded, 'other-id', 'device-manager-a'), null);
  assert.equal(decodeFragmentedPeerOperation(encoded, 'op-123', 'device-manager-b'), null);
  assert.equal(decodeFragmentedPeerOperation(JSON.stringify({ kind: 'PACKET', packet }), 'op-123', 'device-manager-a'), null);
});
