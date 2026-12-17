import https from 'node:https';
import { readFileSync, mkdirSync, readdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { timingSafeEqual, createHash } from 'node:crypto';
import { isScopedToDevice, isValidDeviceId } from './device-scope.mjs';
import { isAuthorizedPeer, parsePeerTokens } from './peer-auth.mjs';

const { MESH_TLS_KEY, MESH_TLS_CERT, MESH_TOKEN, MESH_ORIGIN, MESH_DEVICE_ID, MESH_PEER_TOKENS = '{}', MESH_DIR = './mesh-spool', PORT = '8443' } = process.env;
if (!MESH_TLS_KEY || !MESH_TLS_CERT || !MESH_TOKEN || MESH_TOKEN.length < 32 || !MESH_ORIGIN || !isValidDeviceId(MESH_DEVICE_ID)) {
  throw new Error('Set TLS key/cert, MESH_ORIGIN, a valid MESH_DEVICE_ID and a random MESH_TOKEN of at least 32 characters');
}
const peerTokens = parsePeerTokens(MESH_PEER_TOKENS);
mkdirSync(MESH_DIR, { recursive: true, mode: 0o700 });
const digest = s => createHash('sha256').update(s).digest();
const expected = digest('Bearer ' + MESH_TOKEN);
const validId = isValidDeviceId;
const server = https.createServer({key: readFileSync(MESH_TLS_KEY), cert: readFileSync(MESH_TLS_CERT)}, async (req, res) => {
  const reply = (code, obj) => { res.writeHead(code, {'Content-Type':'application/json', 'Cache-Control':'no-store', 'Access-Control-Allow-Origin':MESH_ORIGIN, 'Vary':'Origin'}); res.end(JSON.stringify(obj)); };
  if (req.headers.origin && req.headers.origin !== MESH_ORIGIN) return reply(403, {error:'origin'});
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {'Access-Control-Allow-Origin':MESH_ORIGIN,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,X-Mesh-Device','Vary':'Origin'}); return res.end();
  }
  const url = new URL(req.url, 'https://localhost');
  const authorization = req.headers.authorization || '';
  if (req.method === 'POST' && url.pathname === '/enqueue') {
    if (!isAuthorizedPeer(req.headers['x-mesh-device'], authorization, peerTokens)) return reply(401, {error:'unauthorized_peer'});
  } else if (!timingSafeEqual(digest(authorization), expected)) return reply(401, {error:'unauthorized'});
  try {
    if (req.method === 'GET' && url.pathname === '/health') return reply(200, {ok:true});
    if (req.method === 'GET' && url.pathname === '/inbox') {
      const device = url.searchParams.get('device');
      if (!validId(device)) return reply(400, {error:'device'});
      if (!isScopedToDevice(device, MESH_DEVICE_ID)) return reply(403, {error:'device_scope'});
      const dir = join(MESH_DIR, device);
      mkdirSync(dir, {recursive:true, mode:0o700});
      const messages = readdirSync(dir).filter(f => /^[a-zA-Z0-9_-]+\.json$/.test(f)).slice(0,100).map(f => JSON.parse(readFileSync(join(dir,f),'utf8')));
      return reply(200, {messages});
    }
    if (req.method === 'POST' && ['/enqueue','/ack'].includes(url.pathname)) {
      let body = ''; let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return reply(413, {error:'too large'});
        body += chunk.toString('utf8');
      }
      let data; try { data = JSON.parse(body); } catch { return reply(400, {error:'json'}); }
      if (!data || !validId(data.to) || !validId(data.id)) return reply(400, {error:'id'});
      if (!isScopedToDevice(data.to, MESH_DEVICE_ID)) return reply(403, {error:'device_scope'});
      const dir = join(MESH_DIR, data.to);
      mkdirSync(dir, {recursive:true, mode:0o700});
      const file = join(dir, data.id + '.json');
      if (url.pathname === '/ack') {
        try { unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        return reply(200, {ok:true});
      }
      if (typeof data.ciphertext !== 'string' || !data.ciphertext || data.ciphertext.length > 60000) return reply(400, {error:'ciphertext'});
      // Immutable IDs: repeated deliveries cannot overwrite an existing envelope.
      try { writeFileSync(file, JSON.stringify({to:data.to,id:data.id,ciphertext:data.ciphertext}), {flag:'wx',mode:0o600}); }
      catch(e) { if (e.code !== 'EEXIST') throw e; }
      return reply(200, {queued:true});
    }
    return reply(404, {error:'not found'});
  } catch { return reply(500, {error:'storage failure'}); }
});
server.listen(Number(PORT), '0.0.0.0', () => console.log('Mesh node HTTPS listening on', PORT));
