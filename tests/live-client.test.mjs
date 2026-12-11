import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchTournament, liveDown, liveFor } from '../src/lib/live-client.mjs';
import { retryDelay } from '../src/lib/live-poll.mjs';

test('tournament readers share pending and settled responses, then revalidate after 28 seconds', async t => {
  const clock = t.mock.method(Date, 'now', () => 1_000);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"data":{}}'));
  const first = fetchTournament('ttl-test');
  assert.strictEqual(fetchTournament('ttl-test'), first);
  const result = await first;
  clock.mock.mockImplementation(() => 28_999);
  assert.strictEqual(await fetchTournament('ttl-test'), result);
  assert.equal(fetch.mock.callCount(), 1);
  clock.mock.mockImplementation(() => 29_000);
  assert.notStrictEqual(await fetchTournament('ttl-test'), result);
  assert.equal(fetch.mock.callCount(), 2);
});

test('tournament failures are retryable', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(fetchTournament('failure-test'), /503/);
  fetch.mock.mockImplementation(async () => new Response('{"data":{}}'));
  assert.deepEqual(await fetchTournament('failure-test'), { data: {} });
});

test('overlapping fixture batches fetch only uncached IDs and cache missing documents', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const documents = JSON.parse(options.body).documents;
    requests.push(documents.map(name => name.split('/').at(-1)));
    return Response.json(
      documents.map(name => (name.endsWith('/fixture-c') ? { missing: name } : { found: { name, fields: { status: { stringValue: 'C' } } } })),
    );
  });
  const first = liveFor('batch-test', ['fixture-a', 'fixture-b']);
  const second = liveFor('batch-test', ['fixture-b', 'fixture-c']);
  assert.deepEqual([...(await first).keys()], ['fixture-a', 'fixture-b']);
  assert.deepEqual([...(await second).keys()], ['fixture-b']);
  const third = await liveFor('batch-test', ['fixture-a', 'fixture-c']);
  assert.deepEqual([...third.keys()], ['fixture-a']);
  assert.equal(liveDown(third), false);
  assert.deepEqual(requests, [['fixture-a', 'fixture-b'], ['fixture-c']]);
});

test('a failed fixture batch leaves its IDs available for retry', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const failed = await liveFor('fixture-failure-test', ['retry-fixture']);
  assert.equal(liveDown(failed), true);
  fetch.mock.mockImplementation(async () => Response.json([]));
  assert.equal(liveDown(await liveFor('fixture-failure-test', ['retry-fixture'])), false);
  assert.equal(fetch.mock.callCount(), 2);
});

test('backoff doubles from 8 seconds, caps at 60 seconds and applies jitter', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 20].map(failures => retryDelay(failures, () => 0)),
    [8_000, 16_000, 32_000, 60_000, 60_000],
  );
  assert.equal(
    retryDelay(3, () => 0.5),
    28_800,
  );
  assert.equal(
    retryDelay(4, () => 1),
    48_000,
  );
});
