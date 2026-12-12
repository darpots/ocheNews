import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventStats } from '../src/lib/event-stats.mjs';
import { slimStats, timelineLegs } from '../src/lib/pdc/feed.mjs';

const player = (id, ranking) => ({ id, name: id, ranking });
const favourite = player('Favourite', 1);
const contender = player('Contender', 30);
const qualifier = player('Qualifier', null);
const stats = (avg, t80, hi, co, cs, ca) => ({ avg, t80, hi, co, cs, ca });
const match = (id, p1, p2, data = {}) => ({ id, status: 'result', p1, p2, s1: 3, s2: 1, winner: p1.id, ...data });
const event = (...stages) => ({ id: '123', name: 'World Championship', stages });
const round = (fixtures, sets = false) => ({ name: 'Last 128', sets, fixtures });

test('summarises completed matches and includes match details in the leaderboards', () => {
  const summary = eventStats(
    event(
      round([
        match('a', favourite, contender, { stats: [stats(100, 6, 100, 50, 3, 6), stats(90, 2, 80, 20, 1, 5)] }),
        match('live', favourite, contender, { status: 'live', stats: [stats(110, 10, 170, 100)] }),
      ]),
      round([match('b', contender, favourite, { legs: [9, 4], stats: [stats(91, 0, 40, 25), stats(99, 3, 150, 20, 2, 10)] })], true),
    ),
  );
  assert.deepEqual(summary.headline, { matches: 2, legs: 17, total180s: 11, average: 95, partial180s: false, partialAverage: false });
  assert.equal(summary.finishes[0].value, 150);
  assert.equal(summary.most180s[0].value, 6);
  assert.deepEqual(summary.averages[0].score, [3, 1]);
  assert.equal(summary.averages[0].round, 'Last 128');
  assert.equal(summary.averages[0].opponent?.id, contender.id);
  assert.equal(summary.averages[0].fixtureId, 'a');
  assert.deepEqual(
    summary.checkouts.map(row => [row.player.id, row.value, row.method]),
    [
      [favourite.id, 31.25, 'event'],
      [contender.id, 25, 'match'],
    ],
  );
});

test('shows missing legs and partial stat coverage without treating set scores as legs', () => {
  const summary = eventStats(event(round([match('a', favourite, contender, { stats: [stats(90, 0, 0, 0, 1, 9), null] })], true)));
  assert.deepEqual(summary.headline, { matches: 1, legs: null, total180s: 0, average: 90, partial180s: true, partialAverage: true });
  assert.deepEqual(summary.checkouts, []);
  assert.deepEqual(summary.finishes, []);
  assert.deepEqual(summary.most180s, []);
  assert.equal(eventStats(event()).headline.total180s, null);
});

test('qualifier wins rank by the strength of the beaten player before ranked upsets', () => {
  const summary = eventStats(
    event(round([match('a', qualifier, contender), match('b', contender, favourite), match('c', qualifier, favourite), match('d', favourite, qualifier)])),
  );
  assert.deepEqual(
    summary.upsets.map(row => [row.fixtureId, row.value]),
    [
      ['c', null],
      ['a', null],
      ['b', 29],
    ],
  );
});

test('filters and limits movers, with an archived ranking fallback for a different race', () => {
  const entrant = player('Entrant', 60);
  const tournament = event(round([match('a', favourite, contender), match('b', entrant, null, { status: 'upcoming' })]));
  const race = {
    event: { id: 123 },
    race: [
      { id: favourite.id, pos: 1, live: 3 },
      { id: contender.id, pos: 30, live: 25 },
      { id: entrant.id, pos: 60, live: 42 },
      { id: 'Outsider', pos: 81, live: 10 },
    ],
  };
  const elo = {
    players: [
      { id: favourite.id, last: { name: '2026/27 World Championship', delta: 7 } },
      { id: contender.id, last: { name: '2026 World Championship', delta: -8 } },
      { id: entrant.id, last: { name: '2026 World Masters', delta: 12 } },
    ],
  };
  const archive = eventStats(tournament, { race, elo });
  assert.deepEqual(
    archive.ranking.gainers.map(row => row.value),
    [18, 5],
  );
  assert.deepEqual(
    archive.ranking.losers.map(row => row.value),
    [-2],
  );
  assert.deepEqual(
    archive.form.gainers.map(row => row.value),
    [7],
  );
  assert.deepEqual(
    archive.form.losers.map(row => row.value),
    [-8],
  );
  assert.deepEqual(eventStats(tournament, { race: { ...race, event: { id: 124 } }, archived: archive }).ranking, archive.ranking);
});

test('extracts timeline fields while preserving unknowns and rejecting incomplete set scores', () => {
  const attributes = {
    fixtureMeta: {
      participant1Data: { threeDartAverage: '95.2', score140plus: 10, score100plus: 12, checkouts: 5, checkoutAttempts: 20 },
      participant2Data: { threeDartAverage: 91 },
    },
    summary: {
      setScores: [
        { participant1Legs: 3, participant2Legs: 0 },
        { participant1Legs: 3, participant2Legs: 2 },
      ],
    },
  };
  const payload = { data: { attributes } };
  assert.deepEqual(slimStats(payload)?.[0], { avg: 95.2, f9: null, t80: 0, co: null, hi: null, t40: 10, t00: 12, cs: 5, ca: 20 });
  assert.equal(slimStats(payload)?.[1]?.ca, null);
  assert.deepEqual(timelineLegs(payload, 2), [6, 2]);
  assert.equal(timelineLegs(payload, 3), null);
  assert.equal(timelineLegs({}), null);
});

test('event totals: 180s and averages per player across all their matches', () => {
  const summary = eventStats(
    event(
      round([
        match('a', favourite, contender, { stats: [stats(100, 6, 100, 50), stats(90, 2, 80, 20)] }),
        match('b', contender, qualifier, { stats: [stats(96, 5, 60, 40), stats(80, 0, 40, 10)] }),
      ]),
    ),
  );
  // Nobody has two matches in ten players' worth, so every player with an average counts.
  assert.equal(summary.eventAverageMin, 1);
  assert.deepEqual(
    summary.eventAverages.map(row => [row.player.id, row.value, row.matches]),
    [
      [favourite.id, 100, 1],
      [contender.id, 93, 2],
      [qualifier.id, 80, 1],
    ],
  );
  assert.deepEqual(
    summary.total180sByPlayer.map(row => [row.player.id, row.value, row.matches]),
    [
      [contender.id, 7, 2],
      [favourite.id, 6, 1],
    ],
  );
});
