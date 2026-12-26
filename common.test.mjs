// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { splitPrompt, connect, must, keepTrying, every } from './common.js';

test('splits a prompt into a name and a description at the first colon', () => {
  assert.deepEqual(splitPrompt('Album Cover : The shot: tonight'), { name: 'Album Cover', detail: 'The shot: tonight' });
  assert.deepEqual(splitPrompt('Dancing at 10:30'), { name: 'Dancing at 10:30', detail: '' });
});

test('a request that hangs is given up and may be tried again', async () => {
  runInThisContext(readFileSync(new URL('./vendor/supabase-2.121.0.js', import.meta.url), 'utf8'));
  const { fetch } = globalThis;
  const { timeout } = AbortSignal;
  AbortSignal.timeout = () => timeout.call(AbortSignal, 20);
  globalThis.fetch = (url, { signal }) => new Promise((_, reject) => { signal.onabort = () => reject(signal.reason); });
  try {
    const keepAlive = setTimeout(() => {}, 5000);
    await assert.rejects(must(connect('test').rpc('submit_photo')), { dropped: true });
    clearTimeout(keepAlive);
  } finally {
    globalThis.fetch = fetch;
    AbortSignal.timeout = timeout;
  }
});

test('tries again after a dropped connection, but not after a refusal', async () => {
  let calls = 0;
  const failing = (times, error) => async () => { if (++calls <= times) throw error; return 'sent'; };
  assert.equal(await keepTrying(failing(2, { dropped: true }), () => {}, [0, 0, 0]), 'sent');
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(keepTrying(failing(9, { message: 'The game is closed' }), () => {}, [0, 0]), { message: 'The game is closed' });
  assert.equal(calls, 1);
});

test('updates wait for the last one to finish', async () => {
  let tick, calls = 0, finish;
  const { setInterval } = globalThis;
  globalThis.setInterval = () => {};
  globalThis.document = { hidden: false, addEventListener: (_, listener) => { tick = listener; } };
  every(0, () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  globalThis.setInterval = setInterval;
  tick(); tick(); tick();
  assert.equal(calls, 1);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  tick();
  assert.equal(calls, 2);
});
