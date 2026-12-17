import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshPeerTransport } from './meshPeerTransport';

const endpoint = (port: number) => ({baseUrl:'https://node.example:' + port, token:'t'.repeat(40)});
function response(value: unknown) { return new Response(JSON.stringify(value), {status:200, headers:{'Content-Type':'application/json'}}); }

test('routes outbound messages to the recipient node and keeps inbox local', async () => {
  const requests: Array<{url:string;init?:RequestInit}> = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); requests.push({url,init});
    if (url.includes('/inbox?')) return response({messages:[{id:'m1',to:'device-A',senderDeviceId:'device-B',ciphertext:'opaque'}]});
    return response({ok:true});
  }) as typeof fetch;
  const signer = async () => ({'X-Mesh-Timestamp':'1000','X-Mesh-Nonce':'1234567890abcdef','X-Mesh-Signature':'signed'});
  const transport = new MeshPeerTransport('device-A', endpoint(8443), {'device-B':endpoint(8444),'device-C':endpoint(8445)}, fetcher, signer);
  await transport.enqueue('device-B','message-1',{format:'hesab-sync-encrypted'} as never);
  const messages = await transport.inbox('device-A');
  await transport.removeAfterApply('device-A','m1');
  assert.equal(messages.length,1);
  assert.match(requests[0].url,/^https:\/\/node\.example:8444\/enqueue$/);
  assert.equal(new Headers(requests[0].init?.headers).get('X-Mesh-Device'),'device-A');
  assert.equal(new Headers(requests[0].init?.headers).get('X-Mesh-Signature'),'signed');
  assert.match(requests[1].url,/^https:\/\/node\.example:8443\/inbox/);
  assert.equal(new Headers(requests[1].init?.headers).has('X-Mesh-Device'),false);
  assert.match(requests[2].url,/^https:\/\/node\.example:8443\/ack$/);
});

test('does not silently fall back to another peer when a direct route is absent', async () => {
  const transport = new MeshPeerTransport('device-A', endpoint(8443), {'device-B':endpoint(8444)},
    (async () => response({ok:true})) as typeof fetch);
  await assert.rejects(() => transport.enqueue('device-C','message-2',{format:'hesab-sync-encrypted'} as never), /endpoint/);
});

test('does not permit polling or deleting another device inbox', async () => {
  const transport = new MeshPeerTransport('device-A', endpoint(8443), {'device-B':endpoint(8444)},
    (async () => response({messages:[]})) as typeof fetch);
  await assert.rejects(() => transport.inbox('device-B'), /محلی/);
  await assert.rejects(() => transport.removeAfterApply('device-B','m1'), /محلی/);
});
test('wraps a final-recipient envelope for exactly one configured relay hop', async () => {
  const requests: Array<{url:string;init?:RequestInit}> = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({url:String(input),init});
    return response({queued:true});
  }) as typeof fetch;
  const signer = async () => ({'X-Mesh-Timestamp':'1000','X-Mesh-Nonce':'1234567890abcdef','X-Mesh-Signature':'signed'});
  const transport = new MeshPeerTransport('device-A',endpoint(8443),{
    'device-B':endpoint(8444),'device-C':endpoint(8445),
  },fetcher,signer,{'device-C':'device-B'});
  await transport.enqueue('device-C','message-relay',{format:'hesab-sync-encrypted'} as never);
  assert.match(requests[0].url,/node\.example:8444\/enqueue$/);
  const body = JSON.parse(String(requests[0].init?.body));
  assert.equal(body.to,'device-B');
  const relay = JSON.parse(body.ciphertext);
  assert.equal(relay.format,'hesab-mesh-relay-v1');
  assert.equal(relay.originDeviceId,'device-A');
  assert.equal(relay.targetDeviceId,'device-C');
  assert.equal(relay.viaDeviceId,'device-B');
  assert.equal(relay.hopCount,1);
  assert.equal(relay.maxHops,2);
});

test('rejects relay routes that point to the destination or an unknown intermediary', () => {
  assert.throws(() => new MeshPeerTransport('device-A',endpoint(8443),{
    'device-B':endpoint(8444),'device-C':endpoint(8445),
  },fetch,undefined,{'device-C':'device-C'}),/واسط/);
  assert.throws(() => new MeshPeerTransport('device-A',endpoint(8443),{
    'device-B':endpoint(8444),
  },fetch,undefined,{'device-C':'device-C2'}),/واسط/);
});


test('checks local and both peer endpoints independently', async () => {
  const checked: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input); checked.push(url);
    return url.includes(':8445/')
      ? new Response(JSON.stringify({error:'offline'}), {status:503})
      : response({ok:true});
  }) as typeof fetch;
  const transport = new MeshPeerTransport('device-A', endpoint(8443), {
    'device-B':endpoint(8444), 'device-C':endpoint(8445),
  }, fetcher);
  const result = await transport.checkConnections();
  assert.deepEqual(Object.keys(result).sort(), ['device-A','device-B','device-C']);
  assert.equal(result['device-A'].ok, true);
  assert.equal(result['device-B'].ok, true);
  assert.equal(result['device-C'].ok, false);
  assert.match(result['device-C'].detail, /503/);
  assert.equal(checked.length, 3);
});
