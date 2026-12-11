import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreLegs } from '../src/scripts/match/scoring.mjs';
import { completeTimeline, matchFormat } from '../src/scripts/match/timeline.ts';

// PDC fixture 481604, Dobey v Zong. The unqualified timeline returns set 4.
const worldChampionship = {
  format: { numberOfSets: 5, numberOfLegsPerSet: 5, twoClearLegsToWin: true },
  score: /** @type {[number, number]} */ ([3, 1]),
  winners: /** @type {(0 | 1)[][]} */ ([
    [0, 0, 0],
    [0, 1, 1, 1],
    [0, 1, 0, 0],
    [1, 0, 0, 0],
  ]),
};

const setLegs = worldChampionship.winners.flatMap((winners, set) =>
  winners.map((winner, leg) => ({
    set: set + 1,
    n: leg + 1,
    starter: /** @type {0 | 1} */ ((set + leg) % 2),
    winner,
  })),
);

test('scores all sets and marks breaks from the player who started each leg', () => {
  const rows = scoreLegs(setLegs, true, worldChampionship.format, worldChampionship.score);
  assert.deepEqual(
    rows.map(({ number, sets, legs, broken }) => [number, sets.join('-'), legs.join('-'), broken]),
    [
      ['1.1', '0-0', '1-0', false],
      ['1.2', '0-0', '2-0', true],
      ['1.3', '1-0', '3-0', false],
      ['2.1', '1-0', '1-0', true],
      ['2.2', '1-0', '1-1', true],
      ['2.3', '1-0', '1-2', false],
      ['2.4', '1-1', '1-3', true],
      ['3.1', '1-1', '1-0', false],
      ['3.2', '1-1', '1-1', false],
      ['3.3', '1-1', '2-1', false],
      ['3.4', '2-1', '3-1', true],
      ['4.1', '2-1', '0-1', false],
      ['4.2', '2-1', '1-1', false],
      ['4.3', '2-1', '2-1', true],
      ['4.4', '3-1', '3-1', false],
    ],
  );
});

test('uses a running match score for Players Championship and Premier League fixtures', () => {
  const fixtures = [
    // PDC 489469, Players Championship 1 final.
    { winners: [1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0], first: 1, score: [8, 6] },
    // PDC 488027, Premier League Night 1 final.
    { winners: [1, 1, 0, 1, 0, 1, 0, 1, 0, 1], first: 0, score: [4, 6] },
  ];
  for (const { winners, first, score } of fixtures) {
    const legs = winners.map((winner, i) => ({
      set: 1,
      n: i + 1,
      starter: /** @type {0 | 1} */ ((i + first) % 2),
      winner: /** @type {0 | 1} */ (winner),
    }));
    const rows = scoreLegs(legs, false, { numberOfSets: 1 }, /** @type {[number, number]} */ (score));
    assert.deepEqual(
      rows.map(row => row.number),
      legs.map(leg => String(leg.n)),
    );
    assert.deepEqual(rows.at(-1)?.legs, score);
    assert.deepEqual(rows[0].legs, [0, 1]);
    assert.equal(rows[0].broken, first === 0);
  }
});

test('loads the other completed sets and assigns each leg to its actual set', async t => {
  /** @returns {NonNullable<import('../src/scripts/match/timeline.ts').TimelineDoc>} */
  const setDoc = set => ({
    data: {
      attributes: {
        set,
        resultMetric: /** @type {const} */ ('sets'),
        legs: setLegs.filter(leg => leg.set === set).map(leg => ({ legNumber: leg.n, visits: [] })),
      },
    },
  });
  const fixture = {
    participant1: { participantID: 1 },
    participant2: { participantID: 2 },
    startDate: '2025-12-16',
    status: 'Result',
    participant1Score: 3,
    participant2Score: 1,
  };
  const last = setDoc(4);
  const checkout = { order: 101, visitNumber: 8, isParticipant1: false, remaining: 0 };
  last.data.attributes.legs[0].visits.push(checkout, { ...checkout, order: 15 });
  const fetch = t.mock.method(globalThis, 'fetch', url => Promise.resolve(Response.json(setDoc(Number(new URL(url).searchParams.get('setNumber'))))));
  assert.equal(matchFormat(fixture, last.data.attributes).setPlay, true);
  assert.equal(matchFormat({ ...fixture, tournamentStage: worldChampionship.format }).setPlay, true);
  assert.equal(matchFormat(fixture, { resultMetric: 'legs', legs: [] }).setPlay, false);
  const completed = await completeTimeline('481604', last, fixture);
  assert.deepEqual(completed?.data.attributes.legs.find(leg => leg.setNumber === 4)?.visits, [checkout]);
  assert.deepEqual(
    fetch.mock.calls.map(call => new URL(call.arguments[0]).search),
    ['?setNumber=1', '?setNumber=2', '?setNumber=3'],
  );
  assert.deepEqual(
    completed?.data.attributes.legs.map(leg => [leg.setNumber, leg.legNumber]),
    setLegs.map(leg => [leg.set, leg.n]),
  );
});
