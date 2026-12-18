import https from 'node:https';
import { readFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { timingSafeEqual, createHash } from 'node:crypto';
import { isScopedToDevice, isValidDeviceId } from './device-scope.mjs';
import { isAuthorizedPeer, parsePeerTokens } from './peer-auth.mjs';
import { parsePeerPublicKeys, verifyPeerSignature } from './peer-signatures.mjs';
import { atomicStoreMessage, cleanupOrphanTempFiles, compactSpoolMessages, createPersistentReplayGuard, createPersistentRateLimiter, getSpoolUsage, positiveInteger, readSpoolMessages, removeSpoolMessage } from './spool-store.mjs';
import { readPeerRegistry, revokePeerCredentials } from './peer-registry.mjs';
import { acceptPairingResponse } from './pairing-acceptance.mjs';
import { createPersistentPairingChallengeGuard } from './spool-store.mjs';
import { readPairingChallenge, removePairingChallenge, savePairingChallenge } from './pairing-challenge-store.mjs';
import { prunePairingRecoveryReceipts, recoverPairingToken, savePairingRecoveryReceipt } from './pairing-recovery-store.mjs';
import { parseRemoteAdminEndpoints, propagatePeerRevocation } from './remote-revocation.mjs';
import { inspectReciprocalPairing } from './pairing-status.mjs';

const {
  MESH_TLS_KEY, MESH_TLS_CERT, MESH_TOKEN, MESH_ORIGIN, MESH_DEVICE_ID,
  MESH_PEER_TOKENS = '{}', MESH_PEER_PUBLIC_KEYS = '{}',
  MESH_DIR = './mesh-spool', MESH_PEER_REGISTRY_FILE, PORT = '8443',
  MESH_MAX_MESSAGES_PER_DEVICE = '1000',
  MESH_MAX_BYTES_PER_DEVICE = '20971520',
  MESH_MAX_ENQUEUES_PER_MINUTE = '120', MESH_SPOOL_RETENTION_DAYS = '0',
} = process.env;
if (!MESH_TLS_KEY || !MESH_TLS_CERT || !MESH_TOKEN || MESH_TOKEN.length < 32 || !MESH_ORIGIN || !isValidDeviceId(MESH_DEVICE_ID)) {
  throw new Error('Set TLS key/cert, MESH_ORIGIN, a valid MESH_DEVICE_ID and a random MESH_TOKEN of at least 32 characters');
}
const persistedRegistry = MESH_PEER_REGISTRY_FILE ? readPeerRegistry(MESH_PEER_REGISTRY_FILE) : null;
let peerTokens = persistedRegistry
  ? Object.freeze(Object.fromEntries(Object.entries(persistedRegistry.peers).map(([id,peer]) => [id,peer.token])))
  : parsePeerTokens(MESH_PEER_TOKENS);
let peerPublicKeys = persistedRegistry
  ? parsePeerPublicKeys(JSON.stringify(Object.fromEntries(Object.entries(persistedRegistry.peers).map(([id,peer]) => [id,peer.publicKeySpki]))))
  : parsePeerPublicKeys(MESH_PEER_PUBLIC_KEYS);
if (Object.keys(peerPublicKeys).length === 0 && !MESH_PEER_REGISTRY_FILE) throw new Error('MESH_PEER_PUBLIC_KEYS must contain at least one trusted sender Ed25519 public key, or configure MESH_PEER_REGISTRY_FILE for managed pairing');
if (Object.keys(peerPublicKeys).some(deviceId => !peerTokens[deviceId]) || Object.keys(peerTokens).some(deviceId => !peerPublicKeys[deviceId])) {
  throw new Error('MESH_PEER_TOKENS and MESH_PEER_PUBLIC_KEYS must contain the same sender device IDs');
}
mkdirSync(MESH_DIR, {recursive:true, mode:0o700});
cleanupOrphanTempFiles(MESH_DIR);
const digest = value => createHash('sha256').update(value).digest();
const expected = digest('Bearer ' + MESH_TOKEN);
const acceptNonce = createPersistentReplayGuard(join(MESH_DIR,'.replay'));
const pairingChallengeDirectory = join(MESH_DIR,'.pairing-challenges');
const pairingRecoveryDirectory = join(MESH_DIR,'.pairing-receipts');
const remoteAdminEndpoints = parseRemoteAdminEndpoints(process.env.MESH_REMOTE_ADMIN_ENDPOINTS || '{}');
prunePairingRecoveryReceipts(pairingRecoveryDirectory);
const consumePairingChallenge = createPersistentPairingChallengeGuard(join(MESH_DIR,'.pairing-consumed'));
const registryPath = MESH_PEER_REGISTRY_FILE || null;
const allowEnqueue = createPersistentRateLimiter(join(MESH_DIR,'.replay'),{limit:positiveInteger(MESH_MAX_ENQUEUES_PER_MINUTE,120,10000)});
const maxMessagesPerDevice = positiveInteger(MESH_MAX_MESSAGES_PER_DEVICE,1000,100000);
const maxBytesPerDevice = positiveInteger(MESH_MAX_BYTES_PER_DEVICE,20 * 1024 * 1024,1024 * 1024 * 1024);
const retentionDays = Number(MESH_SPOOL_RETENTION_DAYS);
if (!Number.isSafeInteger(retentionDays) || retentionDays < 0 || retentionDays > 36500) throw new Error('MESH_SPOOL_RETENTION_DAYS must be 0..36500');
if (retentionDays > 0) {
  for (const entry of readdirSync(MESH_DIR,{withFileTypes:true})) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      compactSpoolMessages(join(MESH_DIR,entry.name),{retentionMs:retentionDays * 24 * 60 * 60 * 1000,maxMessages:maxMessagesPerDevice});
    }
  }
}

async function readBody(req, limit = 65536) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('too large'), {statusCode:413});
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const server = https.createServer({key:readFileSync(MESH_TLS_KEY),cert:readFileSync(MESH_TLS_CERT)}, async (req,res) => {
  const reply = (code,obj) => {
    res.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':MESH_ORIGIN,'Vary':'Origin'});
    res.end(JSON.stringify(obj));
  };
  if (req.headers.origin && req.headers.origin !== MESH_ORIGIN) return reply(403,{error:'origin'});
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {'Access-Control-Allow-Origin':MESH_ORIGIN,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,X-Mesh-Device,X-Mesh-Timestamp,X-Mesh-Nonce,X-Mesh-Signature,X-Mesh-Approved-Fingerprint','Vary':'Origin'});
    return res.end();
  }
  const url = new URL(req.url,'https://localhost');
  const authorization = req.headers.authorization || '';
  let rawBody;
  if (req.method === 'GET' && ['/pairing/status','/pairing/reciprocal-status'].includes(url.pathname)) {
    if (!timingSafeEqual(digest(authorization),expected)) return reply(401,{error:'operator_auth_required'});
    if (!registryPath) return reply(503,{error:'durable_peer_registry_required'});
    try {
      const registry = readPeerRegistry(registryPath);
      if (url.pathname === '/pairing/status') {
        return reply(200,{deviceId:MESH_DEVICE_ID,peerDeviceIds:Object.keys(registry.peers).sort()});
      }
      const result = await inspectReciprocalPairing({
        localDeviceId:MESH_DEVICE_ID,
        localPeerIds:Object.keys(registry.peers),
        endpoints:remoteAdminEndpoints,
      });
      return reply(200,{complete:result.complete,peers:result.peers});
    } catch (error) {
      return reply(500,{error:error instanceof Error ? error.message : 'pairing_status_failed'});
    }
  }
  if (req.method === 'POST' && ['/pairing/challenge','/pairing/accept','/pairing/revoke','/pairing/recover'].includes(url.pathname)) {
    if (!timingSafeEqual(digest(authorization),expected)) return reply(401,{error:'operator_auth_required'});
    try { rawBody = await readBody(req,16_384); }
    catch (error) { return reply(error.statusCode || 400,{error:'body'}); }
    if (url.pathname === '/pairing/challenge') {
      let invitation;
      try { invitation = JSON.parse(rawBody); }
      catch { return reply(400,{error:'json'}); }
      try {
        const saved = savePairingChallenge(pairingChallengeDirectory,invitation,MESH_DEVICE_ID);
        return reply(201,{registered:true,invitationId:saved.invitationId,expiresAt:saved.expiresAt});
      } catch (error) {
        return reply(400,{error:error instanceof Error ? error.message : 'invalid_challenge'});
      }
    }
    if (!registryPath) return reply(503,{error:'durable_peer_registry_required'});
    if (url.pathname === '/pairing/recover') {
      let request;
      try { request = JSON.parse(rawBody); } catch { return reply(400,{error:'json'}); }
      if (!request || Object.keys(request).length !== 3 ||
          typeof request.invitationId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(request.invitationId) ||
          typeof request.deviceId !== 'string' || !isValidDeviceId(request.deviceId) ||
          typeof request.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(request.fingerprint)) {
        return reply(400,{error:'recovery_request'});
      }
      try {
        const recovered = recoverPairingToken({
          directory:pairingRecoveryDirectory,registryPath,
          invitationId:request.invitationId,deviceId:request.deviceId,
          fingerprint:request.fingerprint,
        });
        return reply(200,{recovered:true,deviceId:recovered.deviceId,issuedToken:recovered.token,expiresAt:recovered.expiresAt});
      } catch (error) {
        return reply(404,{error:error instanceof Error ? error.message : 'pairing_recovery_not_found'});
      }
    }
    if (url.pathname === '/pairing/revoke') {
      let request;
      try { request = JSON.parse(rawBody); } catch { return reply(400,{error:'json'}); }
      if (!request || typeof request.deviceId !== 'string' || !isValidDeviceId(request.deviceId) || request.deviceId === MESH_DEVICE_ID) {
        return reply(400,{error:'device'});
      }
      try {
        const registry = revokePeerCredentials(registryPath,request.deviceId);
        peerTokens = Object.freeze(Object.fromEntries(Object.entries(registry.peers).map(([id,peer])=>[id,peer.token])));
        peerPublicKeys = parsePeerPublicKeys(JSON.stringify(Object.fromEntries(Object.entries(registry.peers).map(([id,peer])=>[id,peer.publicKeySpki]))));
        const coordinatorOnly = req.headers['x-mesh-propagation-only'] === '1';
        const propagation = coordinatorOnly
          ? {complete:false,results:[]}
          : await propagatePeerRevocation({
              revokedDeviceId:request.deviceId,
              localDeviceId:MESH_DEVICE_ID,
              remainingPeerIds:Object.keys(registry.peers),
              endpoints:remoteAdminEndpoints,
            });
        return reply(200,{
          localRevoked:true,
          deviceId:request.deviceId,
          remotePropagation:coordinatorOnly ? 'coordinator-managed' : propagation.complete ? 'complete' : 'pending',
          remoteResults:propagation.results,
          note:coordinatorOnly
            ? 'Local revocation completed as part of a coordinator-managed propagation.'
            : propagation.complete
              ? 'Every remaining peer in this registry confirmed local revocation.'
              : 'Local revocation completed; remote propagation remains pending for peers without a successful operator endpoint.',
        });
      } catch (error) {
        return reply(500,{error:error instanceof Error ? error.message : 'revoke_failed'});
      }
    }
    let response;
    try { response = JSON.parse(rawBody); }
    catch { return reply(400,{error:'json'}); }
    if (!response || typeof response.invitationId !== 'string' ||
        req.headers['x-mesh-device'] !== response.responderDeviceId) return reply(400,{error:'response_identity'});
    const invitation = readPairingChallenge(pairingChallengeDirectory,response.invitationId,MESH_DEVICE_ID);
    if (!invitation) return reply(404,{error:'challenge_not_found_or_expired'});
    try {
      const accepted = acceptPairingResponse({
        rawBody,
        signature:req.headers['x-mesh-signature'],
        timestamp:Number(req.headers['x-mesh-timestamp']),
        nonce:req.headers['x-mesh-nonce'],
        invitation,
        approvedFingerprint:req.headers['x-mesh-approved-fingerprint'],
        operatorApproved:true,
        registryPath,
        consumeChallenge:consumePairingChallenge,
      });
      const receiptCreatedAt = Date.now();
      savePairingRecoveryReceipt(pairingRecoveryDirectory,{
        version:1,invitationId:response.invitationId,deviceId:accepted.deviceId,
        fingerprint:accepted.fingerprint,createdAt:receiptCreatedAt,
        expiresAt:receiptCreatedAt + 24 * 60 * 60 * 1000,
      });
      const registry = readPeerRegistry(registryPath);
      peerTokens = Object.freeze(Object.fromEntries(Object.entries(registry.peers).map(([id,peer])=>[id,peer.token])));
      peerPublicKeys = parsePeerPublicKeys(JSON.stringify(Object.fromEntries(Object.entries(registry.peers).map(([id,peer])=>[id,peer.publicKeySpki]))));
      removePairingChallenge(pairingChallengeDirectory,response.invitationId);
      return reply(200,{paired:true,deviceId:accepted.deviceId,fingerprint:accepted.fingerprint,issuedToken:accepted.token,localRegistryUpdated:true,reciprocalPeerConfirmationPending:true});
    } catch (error) {
      return reply(400,{error:error instanceof Error ? error.message : 'pairing_rejected'});
    }
  }
  if (req.method === 'POST' && url.pathname === '/enqueue') {
    try { rawBody = await readBody(req); }
    catch (error) { return reply(error.statusCode || 400,{error:'body'}); }
    const deviceId = req.headers['x-mesh-device'];
    const timestamp = req.headers['x-mesh-timestamp'];
    const nonce = req.headers['x-mesh-nonce'];
    const signature = req.headers['x-mesh-signature'];
    const signed = verifyPeerSignature({deviceId,method:req.method,path:url.pathname,timestamp,nonce,body:rawBody,signature},peerPublicKeys);
    const tokenValid = isAuthorizedPeer(deviceId,authorization,peerTokens);
    if (!signed || !tokenValid) return reply(401,{error:'unauthorized_peer'});
    let nonceAccepted = false;
    try { nonceAccepted = acceptNonce(deviceId,nonce,timestamp); }
    catch { return reply(503,{error:'replay_store_unavailable'}); }
    if (!nonceAccepted) return reply(409,{error:'replay'});
    if (!allowEnqueue(deviceId)) return reply(429,{error:'rate_limited'});
  } else {
    const healthProbe = req.method === 'GET' && url.pathname === '/health';
    let authorized = timingSafeEqual(digest(authorization),expected);
    if (healthProbe && !authorized) {
      const deviceId = req.headers['x-mesh-device'];
      const timestamp = req.headers['x-mesh-timestamp'];
      const nonce = req.headers['x-mesh-nonce'];
      const signature = req.headers['x-mesh-signature'];
      const signed = verifyPeerSignature({deviceId,method:'GET',path:url.pathname,timestamp,nonce,body:'',signature},peerPublicKeys);
      const tokenValid = isAuthorizedPeer(deviceId,authorization,peerTokens);
      if (signed && tokenValid) {
        try { authorized = acceptNonce(deviceId,nonce,timestamp); }
        catch { return reply(503,{error:'replay_store_unavailable'}); }
        if (!authorized) return reply(409,{error:'replay'});
      }
    }
    if (!authorized) return reply(401,{error:'unauthorized'});
  }
  try {
    if (req.method === 'GET' && url.pathname === '/health') return reply(200,{ok:true});
    if (req.method === 'GET' && url.pathname === '/inbox') {
      const device = url.searchParams.get('device');
      if (!isValidDeviceId(device)) return reply(400,{error:'device'});
      if (!isScopedToDevice(device,MESH_DEVICE_ID)) return reply(403,{error:'device_scope'});
      const dir = join(MESH_DIR,device);
      mkdirSync(dir,{recursive:true,mode:0o700});
      return reply(200,{messages:readSpoolMessages(dir,100)});
    }
    if (req.method === 'POST' && ['/enqueue','/ack'].includes(url.pathname)) {
      if (rawBody === undefined) {
        try { rawBody = await readBody(req); }
        catch (error) { return reply(error.statusCode || 400,{error:'body'}); }
      }
      let data;
      try { data = JSON.parse(rawBody); } catch { return reply(400,{error:'json'}); }
      if (!data || !isValidDeviceId(data.to) || !isValidDeviceId(data.id)) return reply(400,{error:'id'});
      if (!isScopedToDevice(data.to,MESH_DEVICE_ID)) return reply(403,{error:'device_scope'});
      const dir = join(MESH_DIR,data.to);
      mkdirSync(dir,{recursive:true,mode:0o700});
      if (url.pathname === '/ack') {
        removeSpoolMessage(dir,data.id + '.json');
        return reply(200,{ok:true});
      }
      if (typeof data.ciphertext !== 'string' || !data.ciphertext || data.ciphertext.length > 60000) return reply(400,{error:'ciphertext'});
      const record = JSON.stringify({to:data.to,id:data.id,senderDeviceId:req.headers['x-mesh-device'],ciphertext:data.ciphertext});
      const file = join(dir,data.id + '.json');
      if (!existsSync(file)) {
        const usage = getSpoolUsage(dir);
        if (usage.messages >= maxMessagesPerDevice || usage.bytes + Buffer.byteLength(record) > maxBytesPerDevice) {
          return reply(507,{error:'spool_full'});
        }
      }
      const stored = atomicStoreMessage(dir,data.id + '.json',record);
      if (stored === 'conflict') return reply(409,{error:'message_id_conflict'});
      return reply(200,{queued:true,duplicate:stored === 'duplicate'});
    }
    return reply(404,{error:'not found'});
  } catch {
    return reply(500,{error:'storage failure'});
  }
});
server.listen(Number(PORT),'0.0.0.0',() => console.log('Mesh node HTTPS listening on',PORT));
