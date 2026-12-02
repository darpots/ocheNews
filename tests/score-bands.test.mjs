import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreBands, visitStats } from '../src/lib/score-bands.mjs';
const await_import = { visitStats };

const v = (score, p1, isBust = false) => ({ score, isParticipant1: p1, isBust });

test('each visit counts in one band only', () => {
  const legs = [
    { visits: [v(180, true), v(177, true), v(171, false), v(170, false), v(131, true), v(130, false), v(97, true), v(91, false), v(90, true), v(60, false)] },
  ];
  assert.deepEqual(scoreBands(legs), [
    [1, 0],
    [1, 1],
    [1, 1],
    [1, 2],
  ]);
});

test('busts are left out', () => {
  assert.deepEqual(scoreBands([{ visits: [v(140, true, true)] }]), [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ]);
});

test('no count when a leg has no visits', () => {
  assert.equal(
    scoreBands([
      { legNumber: 1, visits: [] },
      { legNumber: 2, visits: [v(100, true)] },
    ]),
    null,
  );
  assert.equal(scoreBands([]), null);
});

test('a new leg with no darts yet still counts the rest', () => {
  assert.deepEqual(
    scoreBands([
      { legNumber: 1, visits: [v(100, true)] },
      { legNumber: 2, visits: [] },
    ]),
    [
      [0, 0],
      [0, 0],
      [0, 0],
      [1, 0],
    ],
  );
});

test("first 9 average uses each leg's first three visits; highest checkout from finishing visits", () => {
  const { visitStats } = await_import;
  const legs = [
    { visits: [v(100, true), v(60, false), v(140, true), v(45, false), v(60, true), v(81, false), v(180, true), { ...v(121, true), remaining: 0 }] },
    { visits: [{ ...v(40, false), isBust: true }, v(100, true)] },
  ];
  legs[0].visits.forEach((x, i) => {
    x.order = i;
  });
  legs[1].visits.forEach((x, i) => {
    x.order = i;
  });
  const s = visitStats(legs);
  assert.equal(s.first9[0], (100 + 140 + 60 + 100) / 4);
  assert.equal(s.first9[1], (60 + 45 + 81 + 0) / 4);
  assert.deepEqual(s.hiCheckout, [121, 0]);
});
