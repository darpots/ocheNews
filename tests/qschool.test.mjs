import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qschoolSummary } from '../scripts/qschool.mjs';

const P = id => ({ id, name: `Player ${id}`, country: 'GB-ENG' });
const fx = (round, a, b, w, date = '2027-01-08') => ({ date, round, status: 'result', p1: P(a), p2: P(b), winner: w });
// One Final Stage day: Last 8 (round 3), Last 4 (round 2) with two matches → two card winners.
const day = (date, ids) => ({
  id: date,
  fullName: `UK & Ire Qualifying School Stage 2 Day ${date.slice(-1)}`,
  stages: [
    { name: 'Last 4', round: 1, fixtures: [fx(1, ids[0], ids[2], ids[0], date), fx(1, ids[4], ids[6], ids[4], date)] },
    {
      name: 'Quarter-Final',
      round: 2,
      fixtures: [
        fx(2, ids[0], ids[1], ids[0], date),
        fx(2, ids[2], ids[3], ids[2], date),
        fx(2, ids[4], ids[5], ids[4], date),
        fx(2, ids[6], ids[7], ids[6], date),
      ],
    },
  ],
});

test('Q-School: the last two each day win cards and leave the points list', () => {
  const s = qschoolSummary(2027, [day('2027-01-08', ['1', '2', '3', '4', '5', '6', '7', '8'])]).schools[0]; // UK & Ireland comes first
  assert.deepEqual(
    s.days[0].cards.map(c => c.id),
    ['1', '5'],
  );
  assert.deepEqual(
    s.ranking.map(r => [r.id, r.pts, r.pos]),
    [
      ['3', 1, 1],
      ['7', 1, 1],
    ],
  );
});

test('Q-School: a single school event uses its last four match days', () => {
  /** @type {{ id: string; fullName: string; stages: any[] }} */
  const ev = { id: 'x', fullName: 'UK & Ire Qualifying School', stages: [] };
  for (const d of ['04', '05', '06', '07', '08', '09', '10'])
    ev.stages.push({
      name: 'Last 4',
      round: 1,
      fixtures: [fx(1, `a${d}`, `b${d}`, `a${d}`, `2027-01-${d}`), fx(1, `c${d}`, `d${d}`, `c${d}`, `2027-01-${d}`)],
    });
  const s = qschoolSummary(2027, [ev]).schools[0];
  assert.equal(s.days.length, 4);
  assert.equal(s.days[0].date, '2027-01-07');
});
