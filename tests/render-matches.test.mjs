import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureRow, matchDays, matchRounds, progress, renderTabs, renderRound } from '../src/lib/render-matches.mjs';

const p = (id, name) => ({ id, name, country: 'EN', ranking: 5 });
const fx = (over = {}) => ({
  id: '1',
  date: '2026-12-11',
  time: '19:30',
  status: 'result',
  p1: p('a', 'Ann Arrow'),
  p2: p('b', 'Bob Board'),
  s1: 3,
  s2: 1,
  winner: 'a',
  ...over,
});
const event = days => ({ stages: [{ name: 'Round 1', fixtures: days.map((date, i) => fx({ id: String(i), date, status: i ? 'upcoming' : 'result' })) }] });

test('a result marks the winner and the loser, and links to the match centre', () => {
  const html = fixtureRow(fx(), {});
  assert.match(html, /class="pl l won"/);
  assert.match(html, /class="pl r lost"/);
  assert.match(html, /href="\/match\?id=1"/);
  assert.match(html, /Result/);
});

test('names from the feed are made safe before they go into the page', () => {
  const html = fixtureRow(fx({ p1: p('a', '<img src=x onerror=alert(1)>') }), {});
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
});

test('a later match in an announced session shows its place in the order of play', () => {
  const html = fixtureRow(fx({ status: 'upcoming', s1: null, s2: null, winner: null, order: 3 }), {});
  assert.match(html, /Match 3/);
});

test('the default day is today when there is play, else the latest day played', () => {
  assert.equal(matchDays(event(['2026-12-11', '2026-12-12']), '2026-12-12').def, '2026-12-12');
  assert.equal(matchDays(event(['2026-12-11', '2026-12-13']), '2026-12-12').def, '2026-12-11');
  assert.equal(matchDays(event(['2026-12-14']), '2026-12-12').def, '2026-12-14');
});

test('progress counts finished matches', () => {
  assert.deepEqual(progress(event(['2026-12-11', '2026-12-11', '2026-12-12', '2026-12-12'])), { done: 1, total: 4, pct: 25 });
});

test('the round strip marks the chosen round as pressed and shows its dates', () => {
  const t = {
    stages: [
      { name: 'Last 32', round: 5, fixtures: [fx({ id: '1', date: '2026-12-11' }), fx({ id: '2', date: '2026-12-12' })] },
      { name: 'Quarter-Final', round: 3, fixtures: [fx({ id: '3', date: '2026-12-13', status: 'upcoming' })] },
      { name: 'Final', round: 1, fixtures: [fx({ id: '4', date: '2026-12-14', status: 'upcoming' })] },
    ],
  };
  const { rounds, def } = matchRounds(t, '2026-12-13');
  assert.deepEqual(
    rounds.map(r => r.key),
    ['Last 32', 'Quarter-finals', 'Final'],
  );
  assert.equal(def, 'Quarter-finals');
  const html = renderTabs(rounds, def);
  assert.match(html, /data-round="Quarter-finals" aria-pressed="true"/);
  assert.match(html, /data-round="Last 32" aria-pressed="false"><span>Last 32<\/span><b>11–12 Dec<\/b>/);
  assert.match(html, /data-round="Final" aria-pressed="false"/);
});

test('during an event the schedule opens on today and previous results are loaded on expansion', () => {
  const today = '2026-12-12';
  const friday = '2026-12-11';
  const t = { ...event([friday, today]), start: friday, end: today };
  const { rounds, def } = matchRounds(t, today);
  const html = renderRound(t, rounds, def, {}, today);
  assert.ok(html.indexOf('day-2026-12-12') < html.indexOf('day-2026-12-11'));
  assert.match(html, /aria-expanded="false" aria-controls="results-2026-12-11">Fri 11 Dec · 1 result/);
  assert.doesNotMatch(html, /data-id="0"/);
  const opened = renderRound(t, rounds, def, {}, today, new Set([friday]));
  assert.match(opened, /aria-expanded="true"/);
  assert.match(opened, /data-id="0"/);
});
