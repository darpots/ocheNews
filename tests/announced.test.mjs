import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAnnounced, placeholderRounds, loadAnnounced } from '../scripts/news/announced.mjs';

const tournament = {
  id: '1',
  start: '2026-12-11',
  end: '2027-01-03',
  stages: [
    { name: 'Last 128', fixtures: [{ id: '10', date: '2026-12-11', time: '19:15' }] },
    { name: 'Last 64', fixtures: Array.from({ length: 8 }, (_, i) => ({ id: String(20 + i), date: '2026-12-20', time: '12:30' })) },
  ],
};
const round = fixtures => ({
  round: 'Last 64',
  name: 'x',
  source: 'https://www.pdc.tv/news/x',
  published: '2026-12-15',
  placeholder: ['2026-12-20', '12:30'],
  fixtures,
});

test('the files in the repository are valid', () => {
  assert.deepEqual(checkAnnounced(loadAnnounced()), []);
});

test('a round on one placeholder slot is found; a real schedule is not', () => {
  const r = placeholderRounds(tournament);
  assert.equal(r.length, 1);
  assert.equal(r[0].round, 'Last 64');
  assert.deepEqual(r[0].placeholder, ['2026-12-20', '12:30']);
});

test('a good announced round passes', () => {
  assert.deepEqual(
    checkAnnounced({ schedules: { 1: [round({ 20: ['2026-12-20', '12:30', 1], 21: ['2026-12-21', '19:00', 2] })] }, draws: {}, tournament }),
    [],
  );
});

test('unknown fixtures, dates outside the event, clashing slots and bad sources are caught', () => {
  const errs = checkAnnounced({
    schedules: {
      1: [
        {
          ...round({
            99: ['2026-12-20', '12:30', 1],
            20: ['2027-02-01', '12:30', 1],
            21: ['2026-12-21', '7pm', 1],
            22: ['2026-12-21', '19:00', 1],
            23: ['2026-12-21', '19:00', 1],
          }),
          source: 'https://example.com',
        },
      ],
    },
    draws: {},
    tournament,
  });
  const text = errs.join('\n');
  assert.match(text, /source must be a pdc\.tv page/);
  assert.match(text, /fixture 99 is not in this event's feed/);
  assert.match(text, /outside the event/);
  assert.match(text, /fixture 21 must be/);
  assert.match(text, /two matches share 2026-12-21 19:00 1/);
});

test('a draw needs its shape and no player twice', () => {
  const good = {
    note: 'n',
    stage: 'Last 64',
    matches: [
      [1, 'A', 64, 'B'],
      [null, 'C', null, 'D'],
    ],
  };
  assert.deepEqual(checkAnnounced({ schedules: {}, draws: { 5: good }, tournament }), []);
  const bad = {
    ...good,
    matches: [
      [1, 'A', 64, 'B'],
      [2, 'A', 63, ''],
    ],
  };
  assert.match(checkAnnounced({ schedules: {}, draws: { 5: bad }, tournament }).join('\n'), /match 2 must be/);
  const twice = {
    ...good,
    matches: [
      [1, 'A', 64, 'B'],
      [2, 'A', 63, 'C'],
    ],
  };
  assert.match(checkAnnounced({ schedules: {}, draws: { 5: twice }, tournament }).join('\n'), /A is drawn twice/);
});
