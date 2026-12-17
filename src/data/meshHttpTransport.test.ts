import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshHttpTransport } from './meshHttpTransport';
import type { EncryptedSyncEnvelope } from './syncCrypto';

test('reject insecure endpoints and weak tokens', () => {
  assert.throws(() => new MeshHttpTransport('http://example.test', 'x'.repeat(32)));
  assert.throws(() => new MeshHttpTransport('https://example.test', 'short'));
});

test('queue encrypted envelope and explicitly remove after application', async () => {
  const calls: Array<{url: string; init?: RequestInit}> = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({url: String(input), init});
    return new Response(JSON.stringify(String(input).includes('/inbox') ? {messages:[]} : {ok:true}), {status:200});
  };
  const transport = new MeshHttpTransport('https://example.test', 'x'.repeat(32), fetcher);
  const envelope = {format:'hesab-sync-encrypted', ciphertextB64:'abc'} as EncryptedSyncEnvelope;
  await transport.enqueue('device_B', 'msg_1', envelope);
  assert.deepEqual(await transport.inbox('device_B'), []);
  assert.equal(calls.length, 2);
  await transport.removeAfterApply('device_B', 'msg_1');
  assert.equal(calls[2].url, 'https://example.test/ack');
  await assert.rejects(transport.enqueue('../bad', 'msg', envelope));
});

test('HTTP errors propagate without acknowledging', async () => {
  const fetcher: typeof fetch = async () => new Response('', {status:503});
  const transport = new MeshHttpTransport('https://example.test', 'x'.repeat(32), fetcher);
  await assert.rejects(transport.inbox('device_A'), /503/);
});


test('health check verifies the authenticated endpoint response', async () => {
  let requested = '';
  const transport = new MeshHttpTransport('https://node.example', 'x'.repeat(32), (async (input) => {
    requested = String(input);
    return new Response(JSON.stringify({ok:true}), {status:200});
  }) as typeof fetch);
  await transport.health();
  assert.equal(requested, 'https://node.example/health');
  const unavailable = new MeshHttpTransport('https://node.example', 'x'.repeat(32), (async () =>
    new Response(JSON.stringify({error:'offline'}), {status:503})) as typeof fetch);
  await assert.rejects(unavailable.health(), /503/);
});


test('remote health probes carry a signed GET request envelope', async () => {
  let captured: RequestInit | undefined;
  const transport = new MeshHttpTransport(
    'https://node.example',
    'x'.repeat(32),
    (async (_input,init) => {
      captured=init;
      return new Response(JSON.stringify({ok:true}),{status:200});
    }) as typeof fetch,
    'device-B',
    async (method,path,body) => {
      assert.equal(method,'GET');
      assert.equal(path,'/health');
      assert.equal(body,'');
      return {
        'X-Mesh-Device':'device-B',
        'X-Mesh-Timestamp':'1000',
        'X-Mesh-Nonce':'0123456789abcdef',
        'X-Mesh-Signature':'signed-health-proof',
      };
    },
  );
  await transport.health();
  const headers = captured?.headers as Record<string,string>;
  assert.equal(headers['X-Mesh-Device'],'device-B');
  assert.equal(headers['X-Mesh-Signature'],'signed-health-proof');
});
