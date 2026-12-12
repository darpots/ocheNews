import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanName, normaliseTournament, flag, age, BROADCASTERS } from '../src/lib/pdc.mjs';
import { dateRange } from '../src/lib/format.mjs';

test('cleanName tidies PDC tournament names', () => {
  assert.deepEqual(cleanName('2026 ET14 - Swiss Darts Trophy'), { name: 'Swiss Darts Trophy', tag: 'European Tour 14' });
  assert.deepEqual(cleanName('2026 Premier League Night 3'), { name: 'Premier League', tag: 'Night 3' });
  assert.deepEqual(cleanName('2026/27 World Championship'), { name: 'World Championship', tag: null });
});

test('broadcaster map covers the core events', () => {
  for (const [type, b] of [
    [1, 'sky'],
    [3, 'sky'],
    [4, 'itv'],
    [14, 'pdctv'],
    [30, 'itv'],
  ])
    assert.equal(BROADCASTERS[type], b);
});

test('normaliseTournament marks winners and hides placeholders', () => {
  const t = normaliseTournament({
    data: {
      id: '1',
      attributes: {
        name: '2026 Grand Slam of Darts',
        startDate: '2026-11-14',
        endDate: '2026-11-22',
        type: { tournamentTypeID: '9' },
        stages: [
          {
            roundNumber: 1,
            stage: { name: 'Final' },
            fixtures: [
              {
                fixtureID: 9,
                status: 'Result',
                startDate: '2026-11-22',
                startTime: '20:00:00',
                participant1Score: 16,
                participant2Score: 10,
                winnerParticipantID: '1',
                participant1: { participantID: '1', firstName: 'Luke', lastName: 'Littler' },
                participant2: { participantID: '35295', firstName: 'Player 1', lastName: 'to be confirmed' },
              },
            ],
          },
        ],
      },
    },
  });
  assert.equal(t.broadcaster, 'sky');
  const f = t.stages[0].fixtures[0];
  assert.equal(f.status, 'result');
  assert.equal(f.winner, '1');
  assert.equal(f.p2, null);
  assert.equal(f.time, '20:00');
});

test('helpers', () => {
  assert.equal(age('2007-01-21', new Date('2026-11-15')), 19);
  assert.ok(flag('NL').length > 0 && flag('GB-ENG').length > 0);
  assert.equal(dateRange('2026-12-11', '2027-01-03'), '11 Dec 2026 – 3 Jan 2027');
});

test('under the throw dot: the running total of the visit when the live data has it, else the last visit', async () => {
  const { legFromTurns, visitShown } = await import('../src/lib/pdc.mjs');
  const turn = (i, p, after, turnScore, extra = {}) => ({
    globalTurnIndex: i,
    scoringParticipant: p,
    activeParticipant: 1 - p,
    score: after,
    turnScore,
    dartsThrown: 3,
    isComplete: true,
    ...extra,
  });
  const done = [turn(1, 0, 441, 60), turn(2, 1, 401, 100)];
  // Player 1 has thrown two darts and the scorer has saved the score left (441 → 381): 60 so far.
  const mid = legFromTurns([...done, turn(3, 0, 381, 0, { isComplete: false, dartsThrown: 2 })], 1, 1);
  assert.equal(mid.throwing, 0);
  assert.equal(mid.running, 60);
  assert.deepEqual(visitShown(mid, 0), { n: 60, live: true });
  assert.deepEqual(visitShown(mid, 1), { n: 100, live: false }); // the other player's last visit
  // Darts in but nothing saved yet: no number rather than a wrong one.
  const unsaved = legFromTurns([...done, turn(3, 0, 441, 0, { isComplete: false, dartsThrown: 1 })], 1, 1);
  assert.equal(unsaved.running, null);
  assert.equal(visitShown(unsaved, 0), null);
  // Between visits: each player's last visit total; a bust says so.
  const after = legFromTurns([...done, turn(3, 0, 441, 0, { isBust: true })], 1, 1);
  assert.deepEqual(visitShown(after, 0), { n: 'Bust', live: false });
  // The throw has come to player 2 (no darts yet): their previous 100 goes straight away.
  assert.equal(after.throwing, 1);
  assert.equal(visitShown(after, 1), null);
  // Held on a 180 (homepage: the dot stays with the 180 thrower): the 180 stays under it.
  const held = legFromTurns([...done, turn(3, 0, 261, 180)], 1, 1);
  assert.equal(held.throwing, 1);
  assert.deepEqual(visitShown({ ...held, throwing: 0, holdK: 0 }, 0), { n: 180, live: false });
  assert.equal(visitShown(legFromTurns([], 1, 2), 0), null);
});

test('a delayed leg includes only turns due on the viewer’s TV', async () => {
  const { legFromTurns } = await import('../src/lib/pdc.mjs');
  const due = Date.parse('2026-12-11T20:00:00Z');
  const turns = [
    { globalTurnIndex: 1, scoringParticipant: 0, score: 441, timestamp: '2026-12-11T19:59:59Z' },
    { globalTurnIndex: 2, scoringParticipant: 1, activeParticipant: 0, score: 401, timestamp: { toMillis: () => due } },
    { globalTurnIndex: 3, scoringParticipant: 0, score: 381, isComplete: false, dartsThrown: 2, timestamp: due + 1 },
    { globalTurnIndex: 4, score: 0 },
  ];
  const shown = legFromTurns(turns, 1, 1, due);
  assert.deepEqual(
    shown.visits.map(v => v.remaining),
    [441, 401],
  );
  assert.equal(shown.throwing, 0);
  assert.equal(shown.dartsIn, 0);
  assert.equal(shown.lastAt, due);
  const all = legFromTurns(turns, 1, 1);
  assert.deepEqual(
    all.visits.map(v => v.remaining),
    [441, 401, 0],
  );
  assert.equal(legFromTurns(turns.slice(0, 3), 1, 1, due + 1).running, 60);
});

test('the scoreboard changes sets on the same tick as the delayed checkout', async () => {
  const { legFromTurns, matchAtTime } = await import('../src/lib/pdc.mjs');
  const due = Date.parse('2026-12-11T20:00:00Z');
  const opening = legFromTurns(
    [
      { globalTurnIndex: 1, scoringParticipant: 0, score: 40, timestamp: due - 1000 },
      { globalTurnIndex: 2, scoringParticipant: 0, score: 0, timestamp: due },
    ],
    1,
    1,
  );
  const next = legFromTurns([{ globalTurnIndex: 3, scoringParticipant: 1, score: 401, timestamp: due + 1000 }], 2, 1);
  const raw = { id: '1', status: 'live', set: 2, leg: 1, sets: [1, 0], legs: [0, 0] };
  const before = matchAtTime(raw, [opening, next], due - 1, undefined);
  assert.equal(before?.match.set, 1);
  assert.deepEqual(before?.match.sets, [0, 0]);
  assert.deepEqual(before?.match.legs, [0, 0]);
  assert.deepEqual(
    before?.legs[0].visits.map(v => v.remaining),
    [40],
  );

  const after = matchAtTime(raw, [opening, next], due, undefined);
  assert.equal(after?.match.set, 2);
  assert.deepEqual(after?.match.sets, [1, 0]);
  assert.deepEqual(after?.match.legs, [0, 0]);
  assert.deepEqual(after?.legs[1].visits, []);

  const final = { ...raw, status: 'result', set: 1, legs: [1, 0] };
  assert.equal(matchAtTime(final, [opening], due - 1, undefined)?.match.status, 'live');
  assert.equal(matchAtTime(final, [opening], due, undefined)?.match.status, 'result');
});

test('an untimed checkout needs a recorded score that puts it in the past', async () => {
  const { legFromTurns, matchAtTime } = await import('../src/lib/pdc.mjs');
  const opening = legFromTurns([{ globalTurnIndex: 1, scoringParticipant: 0, score: 0 }], 1, 1);
  const next = legFromTurns([], 1, 2);
  const raw = { id: '1', status: 'live', set: 1, leg: 2, sets: [0, 0], legs: [1, 0] };
  assert.equal(matchAtTime(raw, [opening, next], 2000, undefined), null);
  assert.deepEqual(matchAtTime(raw, [opening, next], 2000, raw)?.match.legs, [1, 0]);
});

test("event dates: the matches' own dates win when the PDC's event dates are wrong", async () => {
  const { trueDates } = await import('../src/lib/pdc.mjs');
  // 2026/27 World Championship: listed 11-30 Nov, matches 11 Dec - 3 Jan.
  assert.deepEqual(trueDates('2026-11-11', '2026-11-30', ['2026-12-11', '2026-12-20', '2027-01-03']), ['2026-12-11', '2027-01-03']);
  // Right dates: unchanged, even when later rounds aren't dated yet.
  assert.deepEqual(trueDates('2025-12-11', '2026-01-03', ['2025-12-11', '2025-12-20']), ['2025-12-11', '2026-01-03']);
  // No match dates: the event's own.
  assert.deepEqual(trueDates('2027-01-14', '2027-01-15', [null]), ['2027-01-14', '2027-01-15']);
});

test('an announced order of play is used only while the feed shows the placeholder', async () => {
  const { withSchedule, normaliseTournament } = await import('../src/lib/pdc.mjs');
  // Littler v Kist: feed placeholder (11 Dec 19:00) -> the announced session.
  const f = withSchedule('10873', { fixtureID: '518512', startDate: '2026-12-11', startTime: '19:00:00.000000' });
  assert.equal(f.startDate, '2026-12-11');
  assert.equal(f.startTime, '19:00:00');
  assert.equal(f.scheduleOrder, 3);
  // Humphries v Bates is on 16 December, evening.
  const ids = Object.entries(JSON.parse(readFileSync(new URL('../src/data/schedules.json', import.meta.url), 'utf8'))['10873'][0].fixtures);
  const hit = ids.find(([, v]) => v[0] === '2026-12-16' && v[1] === '19:00' && v[2] === 3);
  assert.ok(hit);
  const [hid, [hd, ht]] = hit;
  assert.deepEqual([withSchedule('10873', { fixtureID: hid, startDate: '2026-12-11', startTime: '19:00:00' }).startDate, ht], [hd, '19:00']);
  // Once the PDC's own time differs from the placeholder, the feed wins.
  assert.equal(withSchedule('10873', { fixtureID: hid, startDate: '2026-12-16', startTime: '20:15:00' }).startTime, '20:15:00');
  // Other tournaments are untouched.
  assert.equal(withSchedule('99999', { fixtureID: hid, startDate: '2026-12-11', startTime: '19:00:00' }).startDate, '2026-12-11');
  assert.equal(typeof normaliseTournament, 'function');
});
