import test from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, lastDue, tick, countsAsStarted, MAX_STARTS } from '../scripts/clock.mjs';

const job = f => JOBS.find(j => j.file === f);
const iso = ms => new Date(ms).toISOString();

test('hourly job: due at :07 UK time', () => {
  assert.equal(iso(lastDue(job('refresh-data.yml'), Date.parse('2026-12-02T10:20:00Z'))), '2026-12-02T10:07:00.000Z');
  assert.equal(iso(lastDue(job('refresh-data.yml'), Date.parse('2026-12-02T10:05:00Z'))), '2026-12-02T09:07:00.000Z');
});

test('daily job follows UK time through summer time', () => {
  assert.equal(iso(lastDue(job('refresh-players.yml'), Date.parse('2026-12-02T05:00:00Z'))), '2026-12-02T04:40:00.000Z');
  assert.equal(iso(lastDue(job('refresh-players.yml'), Date.parse('2026-07-02T05:00:00Z'))), '2026-07-02T03:40:00.000Z');
});

test('weekly job: Mondays only', () => {
  // Wednesday 2 December 2026 → Monday 30 November, 03:15 UK
  assert.equal(iso(lastDue(job('refresh-photos.yml'), Date.parse('2026-12-02T12:00:00Z'))), '2026-11-30T03:15:00.000Z');
});

test('live site check: morning and evening, each its own slot', () => {
  const [am, pm] = JOBS.filter(j => j.file === 'site-check.yml');
  assert.equal(iso(lastDue(am, Date.parse('2026-12-02T12:00:00Z'))), '2026-12-02T07:15:00.000Z');
  assert.equal(iso(lastDue(pm, Date.parse('2026-12-02T20:00:00Z'))), '2026-12-02T19:45:00.000Z');
});

const quiet = { log() {}, warn() {} };
// 10:20 UTC on 2 Dec: only refresh-data (due 10:07) is inside its window.
const NOW = Date.parse('2026-12-02T10:20:00Z');

function fakeGh(runsFor) {
  const calls = [];
  const gh = async (path, init = {}) => {
    calls.push(`${init.method || 'GET'} ${path.split('?')[0]}`);
    const file = path.match(/workflows\/([^/]+)\//)[1];
    if (init.method === 'POST') return null;
    const r = runsFor(file);
    if (r instanceof Error) throw r;
    return { workflow_runs: r };
  };
  return { gh, calls };
}

test('a cancelled run does not count as started', () => {
  assert.equal(countsAsStarted({ status: 'completed', conclusion: 'cancelled' }), false);
  assert.equal(countsAsStarted({ status: 'completed', conclusion: 'skipped' }), false);
  assert.equal(countsAsStarted({ status: 'completed', conclusion: 'success' }), true);
  assert.equal(countsAsStarted({ status: 'completed', conclusion: 'failure' }), true);
  assert.equal(countsAsStarted({ status: 'queued' }), true);
  assert.equal(countsAsStarted({ status: 'pending' }), true);
});

test('a slot whose only run was cancelled is started again', async () => {
  const { gh, calls } = fakeGh(() => [{ status: 'completed', conclusion: 'cancelled' }]);
  await tick(NOW, new Map(), gh, new Map(), quiet);
  assert.ok(calls.includes('POST /actions/workflows/refresh-data.yml/dispatches'));
});

test('a slot with a queued run is left alone', async () => {
  const { gh, calls } = fakeGh(() => [{ status: 'queued' }]);
  const done = new Map();
  await tick(NOW, done, gh, new Map(), quiet);
  assert.ok(!calls.some(c => c.startsWith('POST')));
  assert.equal(done.size, 1);
});

test('starts are capped per slot', async () => {
  const { gh, calls } = fakeGh(() => []);
  const done = new Map();
  const starts = new Map();
  for (let i = 0; i < MAX_STARTS + 2; i++) await tick(NOW, done, gh, starts, quiet);
  assert.equal(calls.filter(c => c.startsWith('POST')).length, MAX_STARTS);
});

test('one job failing does not stop the others', async () => {
  // 07:20 UTC (UK GMT) on 2 Dec: refresh-data (07:07) and site-check (07:15) are both due.
  const now = Date.parse('2026-12-02T07:20:00Z');
  const { gh, calls } = fakeGh(file => (file === 'refresh-data.yml' ? new Error('500') : []));
  await tick(now, new Map(), gh, new Map(), quiet);
  assert.ok(calls.includes('POST /actions/workflows/site-check.yml/dispatches'));
});
