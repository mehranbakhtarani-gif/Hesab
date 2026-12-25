import test from 'node:test';
import assert from 'node:assert/strict';
import { createSingleFlight } from './singleFlight';

test('concurrent callers share one in-flight operation', async () => {
  let calls = 0;
  let release!: (value: string) => void;
  const run = createSingleFlight(() => {
    calls += 1;
    return new Promise<string>((resolve) => { release = resolve; });
  });

  const first = run();
  const second = run();
  assert.equal(first, second);
  await Promise.resolve();
  assert.equal(calls, 1);
  release('done');
  assert.equal(await first, 'done');
});

test('a rejected operation releases the single-flight lock for retry', async () => {
  let calls = 0;
  const run = createSingleFlight(async () => {
    calls += 1;
    if (calls === 1) throw new Error('temporary failure');
    return 'recovered';
  });

  await assert.rejects(run(), /temporary failure/);
  assert.equal(await run(), 'recovered');
  assert.equal(calls, 2);
});
