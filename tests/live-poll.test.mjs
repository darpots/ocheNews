import assert from 'node:assert/strict';
import test from 'node:test';
import { idlePollDelay } from '../src/lib/live-poll.mjs';

const fixture = (date, time, status = 'upcoming') => ({ date, time, status });
const delay = (fixtures, now) => idlePollDelay(fixtures, Date.parse(now));

test('overnight polls only the schedule, every five minutes', () => {
  assert.equal(delay([fixture('2026-12-12', '12:45')], '2026-12-12T00:20:00Z'), 300_000);
});

test('idle polling wakes at the earliest thirty-minute boundary using UK summer time', () => {
  const fixtures = [fixture('2026-07-12', '18:00'), fixture('2026-07-12', '12:45')];
  assert.equal(delay(fixtures, '2026-07-12T11:13:33Z'), 87_000);
  assert.equal(delay(fixtures, '2026-07-12T11:15:00Z'), 0);
});

test('a live fixture or a pending start earlier today keeps scores active', () => {
  const now = '2026-12-12T12:50:00Z';
  assert.equal(delay([fixture('2026-12-12', '', 'live')], now), 0);
  assert.equal(delay([fixture('2026-12-12', '12:45')], now), 0);
});

test('completed fixtures, stale dates and unknown starts allow idle polling', () => {
  const fixtures = [
    fixture('2026-12-11', '21:00', 'live'),
    fixture('2026-12-12', '12:45', 'result'),
    fixture('2026-12-12', ''),
    fixture('2026-12-13', '13:00'),
  ];
  assert.equal(delay(fixtures, '2026-12-12T13:00:00Z'), 300_000);
});
