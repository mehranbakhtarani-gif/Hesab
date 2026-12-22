import type { MeshDeltaPacket } from './indexedDbVault';

export interface PeerSignal {
  version: 1;
  kind: 'offer' | 'answer';
  sessionId: string;
  fromDeviceId: string;
  toDeviceId: string;
  sdp: RTCSessionDescriptionInit;
  createdAt: string;
}

export interface PeerConnectionCredentials {
  localDeviceId: string;
  localDeviceName: string;
  remoteDeviceId: string;
  sharedToken: string;
}

interface PeerSession {
  sessionId: string;
  connection: RTCPeerConnection;
  credentials: PeerConnectionCredentials;
  channel?: RTCDataChannel;
  authenticated: boolean;
}

const sessionsById = new Map<string, PeerSession>();
const sessionsByDevice = new Map<string, PeerSession>();
const packetListeners = new Set<(packet: MeshDeltaPacket) => void>();
const operationListeners = new Set<(operationId: string, packet: MeshDeltaPacket, fromDeviceId: string) => Promise<boolean>>();
const operationAckListeners = new Set<(operationId: string, fromDeviceId: string) => void>();
const MAX_SIGNAL_BYTES = 96 * 1024;
const MAX_PACKET_BYTES = 512 * 1024;
const MAX_OPERATION_BYTES = 16 * 1024 * 1024;
const OPERATION_CHUNK_BYTES = 10 * 1024;
const MAX_OPERATION_CHUNKS = 1700;
interface IncomingOperationChunks { totalChunks: number; chunks: string[]; receivedBytes: number; }
const incomingOperationChunks = new Map<string, IncomingOperationChunks>();

/** Validate and extract a reassembled OPERATION envelope. */
export function decodeFragmentedPeerOperation(
  encoded: string,
  expectedOperationId: string,
  expectedFromDeviceId: string,
): MeshDeltaPacket | null {
  try {
    const decoded = JSON.parse(encoded) as unknown;
    if (!decoded || typeof decoded !== 'object') return null;
    const operation = decoded as Record<string, unknown>;
    if (operation.kind !== 'OPERATION' || operation.operationId !== expectedOperationId ||
        !operation.packet || typeof operation.packet !== 'object' ||
        (operation.packet as MeshDeltaPacket).fromDeviceId !== expectedFromDeviceId) return null;
    return operation.packet as MeshDeltaPacket;
  } catch {
    return null;
  }
}

function utf8ByteLength(value: string, limit = Number.MAX_SAFE_INTEGER): number {
  let total = 0;
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    total += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (total > limit) return total;
  }
  return total;
}

/** Split by Unicode code point so a UTF-8 sequence is never cut between frames. */
export function splitPeerOperationPayload(encoded: string): string[] | null {
  if (typeof encoded !== 'string') return null;
  const byteLength = utf8ByteLength(encoded, MAX_OPERATION_BYTES);
  if (byteLength > MAX_OPERATION_BYTES) return null;
  if (byteLength <= OPERATION_CHUNK_BYTES) return [encoded];

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const character of encoded) {
    const point = character.codePointAt(0) ?? 0;
    const characterBytes = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (currentBytes + characterBytes > OPERATION_CHUNK_BYTES) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += character;
    currentBytes += characterBytes;
  }
  if (current) chunks.push(current);
  return chunks.length <= MAX_OPERATION_CHUNKS ? chunks : null;
}

function getIceServers(): RTCIceServer[] {
  const raw = (import.meta as ImportMeta & { env?: Record<string, string | undefined> })
    .env?.VITE_P2P_ICE_SERVERS?.trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RTCIceServer => {
      if (!item || typeof item !== 'object') return false;
      const urls = (item as { urls?: unknown }).urls;
      return typeof urls === 'string' || (Array.isArray(urls) && urls.every((url) => typeof url === 'string'));
    });
  } catch {
    return [];
  }
}

function createConnection(): RTCPeerConnection {
  if (typeof RTCPeerConnection === 'undefined') {
    throw new Error('مرورگر فعلی از WebRTC پشتیبانی نمی‌کند.');
  }
  return new RTCPeerConnection({
    iceServers: getIceServers(),
    iceCandidatePoolSize: 0,
  });
}

function waitForIceGathering(connection: RTCPeerConnection, timeoutMs = 18_000): Promise<void> {
  if (connection.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('مهلت آماده‌سازی اتصال شبکه تمام شد؛ دوباره تلاش کنید.'));
    }, timeoutMs);
    const onState = () => {
      if (connection.iceGatheringState === 'complete') {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      connection.removeEventListener('icegatheringstatechange', onState);
    };
    connection.addEventListener('icegatheringstatechange', onState);
  });
}

export function parsePeerSignal(raw: string): PeerSignal {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_SIGNAL_BYTES) {
    throw new Error('کد اتصال مستقیم خالی یا بیش از حد بزرگ است.');
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('ساختار کد اتصال مستقیم معتبر نیست.');
  }
  if (!value || typeof value !== 'object') throw new Error('کد اتصال مستقیم معتبر نیست.');
  const signal = value as Partial<PeerSignal>;
  if (
    signal.version !== 1 ||
    (signal.kind !== 'offer' && signal.kind !== 'answer') ||
    typeof signal.sessionId !== 'string' ||
    !/^[a-zA-Z0-9-]{12,80}$/.test(signal.sessionId) ||
    typeof signal.fromDeviceId !== 'string' ||
    typeof signal.toDeviceId !== 'string' ||
    !signal.sdp || typeof signal.sdp !== 'object' ||
    typeof signal.sdp.sdp !== 'string' ||
    signal.sdp.sdp.length > MAX_SIGNAL_BYTES ||
    typeof signal.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(signal.createdAt)) ||
    (signal.kind === 'offer' && signal.sdp.type !== 'offer') ||
    (signal.kind === 'answer' && signal.sdp.type !== 'answer') ||
    Date.parse(signal.createdAt) > Date.now() + 60_000 ||
    Date.now() - Date.parse(signal.createdAt) > 10 * 60_000
  ) {
    throw new Error('فیلدهای کد اتصال مستقیم ناقص یا نامعتبر هستند.');
  }
  return signal as PeerSignal;
}

function makeSignal(
  kind: PeerSignal['kind'],
  sessionId: string,
  credentials: PeerConnectionCredentials,
  sdp: RTCSessionDescriptionInit,
): PeerSignal {
  return {
    version: 1,
    kind,
    sessionId,
    fromDeviceId: credentials.localDeviceId,
    toDeviceId: credentials.remoteDeviceId,
    sdp,
    createdAt: new Date().toISOString(),
  };
}

function sendPeerAuth(session: PeerSession): void {
  if (session.channel?.readyState !== 'open') return;
  session.channel.send(JSON.stringify({
    kind: 'AUTH',
    deviceId: session.credentials.localDeviceId,
    deviceName: session.credentials.localDeviceName,
    token: session.credentials.sharedToken,
  }));
}

async function deliverReceivedOperation(
  session: PeerSession,
  operationId: string,
  packet: MeshDeltaPacket,
): Promise<void> {
  if (packet.fromDeviceId !== session.credentials.remoteDeviceId) return;
  let applied = false;
  for (const listener of operationListeners) {
    try {
      applied = (await listener(operationId, packet, session.credentials.remoteDeviceId)) || applied;
    } catch {
      // Do not ACK a packet whose durable apply failed.
    }
  }
  if (applied && session.channel?.readyState === 'open') {
    session.channel.send(JSON.stringify({
      kind: 'OPERATION_ACK',
      operationId,
      fromDeviceId: session.credentials.localDeviceId,
    }));
  }
}

function attachChannel(session: PeerSession, channel: RTCDataChannel): void {
  session.channel = channel;
  channel.onopen = () => sendPeerAuth(session);
  channel.onmessage = (event) => {
    if (typeof event.data !== 'string' || utf8ByteLength(event.data, MAX_PACKET_BYTES) > MAX_PACKET_BYTES) return;
    let message: unknown;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    const value = message as Record<string, unknown>;
    if (value.kind === 'AUTH') {
      if (
        value.deviceId !== session.credentials.remoteDeviceId ||
        value.token !== session.credentials.sharedToken
      ) {
        channel.close();
        session.connection.close();
        sessionsByDevice.delete(session.credentials.remoteDeviceId);
        sessionsById.delete(session.sessionId);
        return;
      }
      session.authenticated = true;
      channel.send(JSON.stringify({ kind: 'AUTH_ACK', deviceId: session.credentials.localDeviceId }));
      return;
    }
    if (value.kind === 'AUTH_ACK') return;
    if (!session.authenticated) return;
    if (value.kind === 'OPERATION_ACK') {
      if (typeof value.operationId === 'string' && value.fromDeviceId === session.credentials.remoteDeviceId) {
        for (const listener of operationAckListeners) listener(value.operationId, session.credentials.remoteDeviceId);
      }
      return;
    }
    if (value.kind === 'OPERATION') {
      if (typeof value.operationId !== 'string' || !value.packet || typeof value.packet !== 'object' ||
          (value.packet as MeshDeltaPacket).fromDeviceId !== session.credentials.remoteDeviceId) return;
      void deliverReceivedOperation(session, value.operationId, value.packet as MeshDeltaPacket);
      return;
    }
    if (value.kind === 'OPERATION_CHUNK') {
      if (typeof value.operationId !== 'string' || typeof value.chunk !== 'string' ||
          !Number.isInteger(value.chunkIndex) || !Number.isInteger(value.totalChunks) ||
          (value.totalChunks as number) < 2 || (value.totalChunks as number) > MAX_OPERATION_CHUNKS ||
          (value.chunkIndex as number) < 0 || (value.chunkIndex as number) >= (value.totalChunks as number) ||
          utf8ByteLength(value.chunk, OPERATION_CHUNK_BYTES) > OPERATION_CHUNK_BYTES) return;
      const key = `${session.sessionId}:${value.operationId}`;
      let partial = incomingOperationChunks.get(key);
      if (!partial) {
        if (incomingOperationChunks.size >= 4) {
          const oldest = incomingOperationChunks.keys().next().value;
          if (oldest) incomingOperationChunks.delete(oldest);
        }
        partial = { totalChunks: value.totalChunks as number, chunks: new Array(value.totalChunks as number), receivedBytes: 0 };
        incomingOperationChunks.set(key, partial);
      }
      if (partial.totalChunks !== value.totalChunks) {
        incomingOperationChunks.delete(key);
        return;
      }
      const index = value.chunkIndex as number;
      const previousChunk = partial.chunks[index];
      if (previousChunk !== undefined && previousChunk !== value.chunk) {
        incomingOperationChunks.delete(key);
        return;
      }
      if (previousChunk === undefined) partial.receivedBytes += utf8ByteLength(value.chunk, MAX_OPERATION_BYTES);
      partial.chunks[index] = value.chunk;
      if (partial.receivedBytes > MAX_OPERATION_BYTES) {
        incomingOperationChunks.delete(key);
        return;
      }
      if (partial.chunks.every((chunk) => typeof chunk === 'string')) {
        incomingOperationChunks.delete(key);
        try {
          const packet = decodeFragmentedPeerOperation(
            partial.chunks.join(''), value.operationId, session.credentials.remoteDeviceId,
          );
          if (!packet) return;
          void deliverReceivedOperation(session, value.operationId, packet);
        } catch {
          // A malformed fragmented operation is never acknowledged.
        }
      }
      return;
    }
    if (!value.packet || typeof value.packet !== 'object') return;
    for (const listener of packetListeners) {
      try {
        listener(value.packet as MeshDeltaPacket);
      } catch {
        // A subscriber failure must not break the peer transport.
      }
    }
  };
  channel.onclose = () => {
    session.authenticated = false;
    // A replaced session can finish closing after a new session for the same
    // device has already been registered. Never let the old callback erase it.
    if (sessionsByDevice.get(session.credentials.remoteDeviceId) === session) {
      sessionsByDevice.delete(session.credentials.remoteDeviceId);
    }
    if (sessionsById.get(session.sessionId) === session) {
      sessionsById.delete(session.sessionId);
    }
  };
  channel.onerror = () => {
    session.authenticated = false;
  };
}

function registerSession(sessionId: string, session: PeerSession): void {
  const previous = sessionsByDevice.get(session.credentials.remoteDeviceId);
  if (previous && previous !== session) {
    previous.channel?.close();
    previous.connection.close();
    sessionsById.delete(previous.sessionId);
  }
  session.sessionId = sessionId;
  sessionsById.set(sessionId, session);
  sessionsByDevice.set(session.credentials.remoteDeviceId, session);
  session.connection.onconnectionstatechange = () => {
    if (session.connection.connectionState === 'connected') sendPeerAuth(session);
    if (['failed', 'closed', 'disconnected'].includes(session.connection.connectionState)) {
      session.authenticated = false;
      if (session.connection.connectionState !== 'disconnected') {
        if (sessionsById.get(sessionId) === session) sessionsById.delete(sessionId);
        if (sessionsByDevice.get(session.credentials.remoteDeviceId) === session) {
          sessionsByDevice.delete(session.credentials.remoteDeviceId);
        }
      }
    }
  };
}

export async function createPeerOffer(credentials: PeerConnectionCredentials): Promise<string> {
  if (!credentials.localDeviceId || !credentials.remoteDeviceId || !credentials.sharedToken) {
    throw new Error('اطلاعات هویت یا کلید جفت‌سازی دستگاه ناقص است.');
  }
  if (credentials.localDeviceId === credentials.remoteDeviceId) {
    throw new Error('اتصال به همین دستگاه مجاز نیست.');
  }
  const connection = createConnection();
  const sessionId = `bh-${crypto.randomUUID()}`;
  const session: PeerSession = { sessionId, connection, credentials, authenticated: false };
  registerSession(sessionId, session);
  attachChannel(session, connection.createDataChannel('hesab-workspace-v1', { ordered: true }));
  try {
    await connection.setLocalDescription(await connection.createOffer());
    await waitForIceGathering(connection);
    if (!connection.localDescription) throw new Error('ساخت پیشنهاد WebRTC ناموفق بود.');
    return JSON.stringify(makeSignal('offer', sessionId, credentials, connection.localDescription));
  } catch (error) {
    connection.close();
    sessionsById.delete(sessionId);
    sessionsByDevice.delete(credentials.remoteDeviceId);
    throw error;
  }
}

export async function acceptPeerOffer(
  rawSignal: string,
  credentials: PeerConnectionCredentials,
): Promise<string> {
  const signal = parsePeerSignal(rawSignal);
  if (signal.kind !== 'offer') throw new Error('این کد، پیشنهاد اتصال نیست.');
  if (signal.fromDeviceId !== credentials.remoteDeviceId || signal.toDeviceId !== credentials.localDeviceId) {
    throw new Error('پیشنهاد اتصال متعلق به این دستگاه جفت‌شده نیست.');
  }
  const connection = createConnection();
  const session: PeerSession = { sessionId: signal.sessionId, connection, credentials, authenticated: false };
  registerSession(signal.sessionId, session);
  connection.ondatachannel = (event) => attachChannel(session, event.channel);
  try {
    await connection.setRemoteDescription(signal.sdp);
    await connection.setLocalDescription(await connection.createAnswer());
    await waitForIceGathering(connection);
    if (!connection.localDescription) throw new Error('ساخت پاسخ WebRTC ناموفق بود.');
    return JSON.stringify(makeSignal('answer', signal.sessionId, credentials, connection.localDescription));
  } catch (error) {
    connection.close();
    sessionsById.delete(signal.sessionId);
    sessionsByDevice.delete(credentials.remoteDeviceId);
    throw error;
  }
}

export async function acceptPeerAnswer(rawSignal: string, localDeviceId: string): Promise<void> {
  const signal = parsePeerSignal(rawSignal);
  if (signal.kind !== 'answer') throw new Error('این کد، پاسخ اتصال نیست.');
  if (signal.toDeviceId !== localDeviceId) throw new Error('پاسخ اتصال برای این دستگاه صادر نشده است.');
  const session = sessionsById.get(signal.sessionId);
  if (!session || session.credentials.remoteDeviceId !== signal.fromDeviceId) {
    throw new Error('پیشنهاد متناظر در این دستگاه پیدا نشد یا منقضی شده است.');
  }
  await session.connection.setRemoteDescription(signal.sdp);
}

export function subscribeToPeerPackets(listener: (packet: MeshDeltaPacket) => void): () => void {
  packetListeners.add(listener);
  return () => packetListeners.delete(listener);
}

export function sendPeerPacketToConnectedPeers(packet: MeshDeltaPacket): number {
  const encoded = JSON.stringify({ kind: 'PACKET', packet });
  if (utf8ByteLength(encoded, MAX_PACKET_BYTES) > MAX_PACKET_BYTES) return 0;
  let sent = 0;
  for (const session of sessionsByDevice.values()) {
    if (!session.authenticated || session.channel?.readyState !== 'open') continue;
    try {
      session.channel.send(encoded);
      sent += 1;
    } catch {
      // Keep other peers available if one channel fails.
    }
  }
  return sent;
}

export function getConnectedPeerDeviceIds(): string[] {
  return [...sessionsByDevice.values()]
    .filter((session) => session.authenticated && session.channel?.readyState === 'open')
    .map((session) => session.credentials.remoteDeviceId);
}

export function closePeerConnection(deviceId: string): void {
  const session = sessionsByDevice.get(deviceId);
  if (!session) return;
  session.channel?.close();
  session.connection.close();
  sessionsByDevice.delete(deviceId);
  for (const [id, value] of sessionsById) if (value === session) sessionsById.delete(id);
}

/** Close every active data channel before a user-confirmed local reset. */
export function closeAllPeerConnections(): void {
  for (const deviceId of [...sessionsByDevice.keys()]) closePeerConnection(deviceId);
}


export function subscribeToPeerOperations(listener: (operationId: string, packet: MeshDeltaPacket, fromDeviceId: string) => Promise<boolean>): () => void {
  operationListeners.add(listener);
  return () => operationListeners.delete(listener);
}

export function subscribeToPeerOperationAcks(listener: (operationId: string, fromDeviceId: string) => void): () => void {
  operationAckListeners.add(listener);
  return () => operationAckListeners.delete(listener);
}

export function sendPeerOperationToDevice(deviceId: string, operationId: string, packet: MeshDeltaPacket): boolean {
  const session = sessionsByDevice.get(deviceId);
  if (!session?.authenticated || session.channel?.readyState !== 'open') return false;
  const encoded = JSON.stringify({ kind: 'OPERATION', operationId, packet });
  const chunks = splitPeerOperationPayload(encoded);
  if (!chunks) return false;
  try {
    if (chunks.length === 1) {
      session.channel.send(chunks[0]);
      return true;
    }
    for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
      const message = JSON.stringify({ kind: 'OPERATION_CHUNK', operationId, chunkIndex, totalChunks: chunks.length, chunk: chunks[chunkIndex] });
      if (utf8ByteLength(message, MAX_PACKET_BYTES) > MAX_PACKET_BYTES) return false;
      session.channel.send(message);
    }
    return true;
  } catch {
    return false;
  }
}


/** Exposes listener readiness for browser integration tests; does not mutate transport state. */
export function getPeerOperationListenerCount(): number {
  return operationListeners.size;
}
