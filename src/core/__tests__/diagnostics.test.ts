import assert from 'node:assert/strict';
import test from 'node:test';
import {
  runAccountingIntegritySelfTest,
  runFullSystemDiagnostics,
  runOfflineReadinessTest,
  runSupabaseConnectionTest,
  runWebRtcLoopbackTest,
} from '../diagnostics';

const SAMPLE_CONFIG = {
  url: 'https://example-project.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test_anon_key_123456',
  tableName: 'billion_hesab_sync_ops',
};

test('accounting integrity self-test passes with exact balanced math and conflict-free merge', () => {
  const res = runAccountingIntegritySelfTest();
  assert.equal(res.id, 'accounting_integrity');
  assert.equal(res.status, 'pass');
  assert.equal(res.summaryFa, 'محاسبات تراز و مانده حساب‌ها ۱۰۰٪ دقیق است');
  assert.ok((res.detailsFa?.length ?? 0) >= 3);
});

test('supabase connection test reports missing config clearly in Persian', async () => {
  const res = await runSupabaseConnectionTest({
    config: { url: '', anonKey: '' },
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.explanationFa?.includes('VITE_SUPABASE_URL'));
  assert.ok(res.explanationFa?.includes('VITE_SUPABASE_ANON_KEY'));
});

test('supabase connection test passes on HTTP 200 and measures latency', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify([{ op_id: 'op-1' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  const res = await runSupabaseConnectionTest({
    config: SAMPLE_CONFIG,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'pass');
  assert.equal(typeof res.latencyMs, 'number');
  assert.ok(res.summaryFa.includes('میلی‌ثانیه'));
});

test('supabase connection test maps 401 invalid key error to Persian', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 });

  const res = await runSupabaseConnectionTest({
    config: SAMPLE_CONFIG,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.summaryFa.includes('کلید'));
});

test('supabase connection test maps 404 / PGRST205 missing table to Persian', async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        code: 'PGRST205',
        message: "Could not find the table 'public.billion_hesab_sync_ops'",
      }),
      { status: 404 }
    );

  const res = await runSupabaseConnectionTest({
    config: SAMPLE_CONFIG,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.summaryFa.includes('ساخته نشده'));
});

test('supabase connection test maps 403 / RLS error to Persian', async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({
        code: '42501',
        message: 'permission denied for table billion_hesab_sync_ops',
      }),
      { status: 403 }
    );

  const res = await runSupabaseConnectionTest({
    config: SAMPLE_CONFIG,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.summaryFa.includes('RLS'));
});

test('supabase connection test handles network errors gracefully', async () => {
  const mockFetch = async () => {
    throw new TypeError('Failed to fetch');
  };

  const res = await runSupabaseConnectionTest({
    config: SAMPLE_CONFIG,
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.explanationFa?.length);
});

test('webrtc and offline readiness checks degrade gracefully in non-browser Node runtime', async () => {
  const rtc = await runWebRtcLoopbackTest(200);
  assert.equal(rtc.id, 'webrtc_p2p');
  assert.equal(rtc.status, 'fail');
  assert.ok(rtc.summaryFa.includes('WebRTC'));

  const offline = await runOfflineReadinessTest();
  assert.equal(offline.id, 'offline_readiness');
  assert.equal(offline.status, 'fail');
  assert.ok((offline.detailsFa?.length ?? 0) >= 2);
});

test('runFullSystemDiagnostics runs all 4 checks independently and aggregates summary', async () => {
  const report = await runFullSystemDiagnostics({
    supabase: { config: { url: '', anonKey: '' } },
    webrtcTimeoutMs: 200,
  });
  assert.equal(report.totalCount, 4);
  assert.equal(report.checks.length, 4);
  assert.equal(report.passedCount + report.failedCount, 4);
  const accounting = report.checks.find((c) => c.id === 'accounting_integrity');
  assert.equal(accounting?.status, 'pass');
});

test('supabase connection test rejects postgresql:// database URI with Persian guidance', async () => {
  const res = await runSupabaseConnectionTest({
    config: {
      url: 'postgresql://postgres:password@db.example.supabase.co:5432/postgres',
      anonKey: 'sb_publishable_1234567890abcdef',
    },
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.summaryFa.includes('PostgreSQL'));
});

test('supabase connection test rejects sb_secret_ key in browser', async () => {
  const res = await runSupabaseConnectionTest({
    config: {
      url: 'https://example-project.supabase.co',
      anonKey: 'sb_secret_1234567890abcdef',
    },
  });
  assert.equal(res.status, 'fail');
  assert.ok(res.summaryFa.includes('Secret Key'));
});

test('supabase connection test sends apikey without Authorization Bearer for sb_publishable_ keys', async () => {
  let capturedHeaders: Record<string, string> = {};
  const mockFetch = async (_url: string, init?: RequestInit) => {
    capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const res = await runSupabaseConnectionTest({
    config: {
      url: 'https://example-project.supabase.co',
      anonKey: 'sb_publishable_1234567890abcdef',
    },
    fetchImpl: mockFetch as typeof fetch,
  });
  assert.equal(res.status, 'pass');
  assert.equal(capturedHeaders.apikey, 'sb_publishable_1234567890abcdef');
  assert.equal(capturedHeaders.Authorization, undefined);
});
