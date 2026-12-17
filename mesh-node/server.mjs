import https from 'node:https';
import { readFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { timingSafeEqual, createHash } from 'node:crypto';
import { isScopedToDevice, isValidDeviceId } from './device-scope.mjs';
import { isAuthorizedHealthProbe, isAuthorizedPeer, parsePeerTokens } from './peer-auth.mjs';
import { parsePeerPublicKeys, verifyPeerSignature } from './peer-signatures.mjs';
import { atomicStoreMessage, cleanupOrphanTempFiles, compactSpoolMessages, createPersistentReplayGuard, createPersistentRateLimiter, getSpoolUsage, positiveInteger, readSpoolMessages, removeSpoolMessage } from './spool-store.mjs';
import { readPeerRegistry } from './peer-registry.mjs';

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
const peerTokens = persistedRegistry
  ? Object.freeze(Object.fromEntries(Object.entries(persistedRegistry.peers).map(([id,peer]) => [id,peer.token])))
  : parsePeerTokens(MESH_PEER_TOKENS);
const peerPublicKeys = persistedRegistry
  ? parsePeerPublicKeys(JSON.stringify(Object.fromEntries(Object.entries(persistedRegistry.peers).map(([id,peer]) => [id,peer.publicKeySpki]))))
  : parsePeerPublicKeys(MESH_PEER_PUBLIC_KEYS);
if (Object.keys(peerPublicKeys).length === 0) throw new Error('MESH_PEER_PUBLIC_KEYS must contain at least one trusted sender Ed25519 public key');
if (Object.keys(peerPublicKeys).some(deviceId => !peerTokens[deviceId]) || Object.keys(peerTokens).some(deviceId => !peerPublicKeys[deviceId])) {
  throw new Error('MESH_PEER_TOKENS and MESH_PEER_PUBLIC_KEYS must contain the same sender device IDs');
}
mkdirSync(MESH_DIR, {recursive:true, mode:0o700});
cleanupOrphanTempFiles(MESH_DIR);
const digest = value => createHash('sha256').update(value).digest();
const expected = digest('Bearer ' + MESH_TOKEN);
const acceptNonce = createPersistentReplayGuard(join(MESH_DIR,'.replay'));
const allowEnqueue = createPersistentRateLimiter(join(MESH_DIR,'.replay'),{limit:positiveInteger(MESH_MAX_ENQUEUES_PER_MINUTE,120,10000)});
const maxMessagesPerDevice = positiveInteger(MESH_MAX_MESSAGES_PER_DEVICE,1000,100000);
const maxBytesPerDevice = positiveInteger(MESH_MAX_BYTES_PER_DEVICE,20 * 1024 * 1024,1024 * 1024 * 1024);\nconst retentionDays = Number(MESH_SPOOL_RETENTION_DAYS);\nif (!Number.isSafeInteger(retentionDays) || retentionDays < 0 || retentionDays > 36500) throw new Error('MESH_SPOOL_RETENTION_DAYS must be 0..36500');\nif (retentionDays > 0) {\n  for (const entry of readdirSync(MESH_DIR,{withFileTypes:true})) {\n    if (entry.isDirectory() && !entry.name.startsWith('.')) {\n      compactSpoolMessages(join(MESH_DIR,entry.name),{retentionMs:retentionDays * 24 * 60 * 60 * 1000,maxMessages:maxMessagesPerDevice});\n    }\n  }\n}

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
    res.writeHead(204, {'Access-Control-Allow-Origin':MESH_ORIGIN,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,X-Mesh-Device,X-Mesh-Timestamp,X-Mesh-Nonce,X-Mesh-Signature','Vary':'Origin'});
    return res.end();
  }
  const url = new URL(req.url,'https://localhost');
  const authorization = req.headers.authorization || '';
  let rawBody;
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
    const authorized = healthProbe
      ? isAuthorizedHealthProbe(authorization,MESH_TOKEN,peerTokens)
      : timingSafeEqual(digest(authorization),expected);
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
