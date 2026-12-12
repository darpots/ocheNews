import test from 'node:test';
import assert from 'node:assert/strict';
import { featureTile, matchday, oopRow } from '../src/lib/feature.mjs';

const fx = (id, time, status) => ({ id, date: '2026-12-15', time, status, p1: { name: `A${id}` }, p2: { name: `B${id}` } });
const event = fixtures => ({ stages: [{ name: 'Round 1', sets: true, bestOf: 5, fixtures }] });

test('the match on now is the latest one started; the next is the first not started', () => {
  const md = matchday(event([fx('1', '19:00', 'result'), fx('2', '19:45', 'live'), fx('3', '20:30', 'upcoming')]), '2026-12-15', '20:00');
  assert.equal(md.now?.id, '2');
  assert.equal(md.next?.id, '3');
  assert.equal(md.results[0].id, '1');
  assert.deepEqual(
    md.todays.map(f => f.id),
    ['1', '2', '3'],
  );
});

test('a finished home schedule row links to the match and shows the winner and final set score', () => {
  const fixture = { ...fx('1', '19:00', 'result'), p1: { id: 'a', name: 'Ann Arrow' }, p2: { id: 'b', name: 'Bob Board' }, s1: 3, s2: 0 };
  const { todays } = matchday(event([fixture]), '2026-12-15', '20:00');
  const html = oopRow(todays[0]);
  assert.match(html, /href="\/match\?id=1"/);
  assert.match(html, /class="oop__p w"><span class="oop__n">Arrow/);
  assert.match(html, /3<i class="sdash">–<\/i>0<small>Sets<\/small>/);
});

test('before the session starts, nothing is on now and the first match is next', () => {
  const md = matchday(event([fx('1', '19:00', 'upcoming'), fx('2', '19:45', 'upcoming')]), '2026-12-15', '12:00');
  assert.equal(md.now, null);
  assert.equal(md.next?.id, '1');
});

test('matches without both players (still to be drawn) are left out', () => {
  const md = matchday(event([{ ...fx('1', '19:00', 'upcoming'), p2: null }]), '2026-12-15', '12:00');
  assert.equal(md.todays.length, 0);
});

test('the home tile shows all three darts on the player held after a 180', () => {
  const match = {
    ...fx('1', '19:00', 'live'),
    legNow: {
      set: 1,
      leg: 1,
      left: [321, 501],
      throwing: 0,
      holdK: 0,
      dartsIn: 0,
      visits: [{ order: 1, isParticipant1: true, score: 180 }],
    },
  };
  const html = featureTile(match, 'now', 'World Championship');
  assert.match(html, /ft-big l on[^]*?aria-label="3 darts thrown this visit"/);
  assert.equal((html.match(/class="hit"/g) || []).length, 3);
});
