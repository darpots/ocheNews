import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../scripts/data-plan.mjs';

const cal = { events: [{ start: '2026-12-11', end: '2027-01-03' }] };
const base = { manual: false, calendar: cal, tournament: null, liveRace: { pending: [] } };

test('quiet day: only the three daily slots run', () => {
  assert.deepEqual(Object.values(plan({ ...base, today: '2026-12-02', hour: 9 })).slice(0, 3), [false, false, false]);
  assert.deepEqual(Object.values(plan({ ...base, today: '2026-12-02', hour: 12 })).slice(0, 3), [true, true, true]);
});

test('event day: order of play and live race every hour, calendar still three times', () => {
  const p = plan({ ...base, today: '2026-12-15', hour: 21 });
  assert.equal(p.calendar, false);
  assert.equal(p.tournament, true);
  assert.equal(p.liveRace, true);
});

test('event finished but not yet official: live race keeps running hourly', () => {
  const p = plan({ ...base, today: '2026-12-02', hour: 21, liveRace: { pending: ['10872'] } });
  assert.equal(p.liveRace, true);
  assert.equal(p.tournament, false);
});

test('a manual run refreshes everything', () => {
  const p = plan({ ...base, today: '2026-12-02', hour: 3, manual: true });
  assert.equal(p.calendar && p.tournament && p.liveRace, true);
});

test('the first run of a new UK day rebuilds the site, even on a quiet day', () => {
  const quiet = { ...base, today: '2026-12-02', hour: 0 };
  assert.equal(plan({ ...quiet, siteDay: { day: '2026-12-01' } }).newDay, true);
  assert.equal(plan({ ...quiet, siteDay: { day: '2026-12-02' } }).newDay, false);
  assert.equal(plan({ ...quiet, siteDay: null }).newDay, true);
});
