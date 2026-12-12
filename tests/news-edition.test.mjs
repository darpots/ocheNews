import test from 'node:test';
import assert from 'node:assert/strict';
import { edition, firstStart } from '../scripts/news/edition.mjs';

test('the midday edition goes out at 11 when play starts before 1:30pm, else at 1pm', () => {
  assert.equal(edition({ hour: 11, firstStart: '12:30' }), 'midday');
  assert.equal(edition({ hour: 13, firstStart: '12:30' }), 'none');
  assert.equal(edition({ hour: 13, firstStart: '19:00' }), 'midday');
  assert.equal(edition({ hour: 11, firstStart: '19:00' }), 'none');
  assert.equal(edition({ hour: 13, firstStart: null }), 'midday');
});

test('morning and evening editions are fixed', () => {
  assert.equal(edition({ hour: 5, firstStart: null }), 'morning');
  assert.equal(edition({ hour: 19, firstStart: '12:30' }), 'evening');
  assert.equal(edition({ hour: 9, firstStart: null }), 'none');
});

test("today's first start comes from the tournament's fixtures", () => {
  const t = {
    stages: [
      {
        fixtures: [
          { date: '2026-12-13', time: '19:15' },
          { date: '2026-12-13', time: '12:45' },
          { date: '2026-12-14', time: '12:30' },
        ],
      },
    ],
  };
  assert.equal(firstStart(t, '2026-12-13'), '12:45');
  assert.equal(firstStart(t, '2026-12-15'), null);
});
