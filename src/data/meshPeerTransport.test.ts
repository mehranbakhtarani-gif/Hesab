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