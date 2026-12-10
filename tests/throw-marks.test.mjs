import test from 'node:test';
import assert from 'node:assert/strict';
import { dartPips, lastVisitDarts } from '../src/lib/throw-marks.mjs';

const filled = html => (html.match(/class="hit"/g) || []).length;

test('no dots at the start of a visit, one more for each dart thrown', () => {
  assert.equal(filled(dartPips(true, 0)), 0);
  assert.equal(filled(dartPips(true, 1)), 1);
  assert.equal(filled(dartPips(true, 3)), 3);
  assert.match(dartPips(true, 2), /2 darts thrown/);
});

test('the player not throwing keeps the space but shows nothing', () => {
  assert.doesNotMatch(dartPips(false, 0), / on/);
  assert.match(dartPips(false, 0), /aria-hidden/);
});

test("the visit just thrown keeps its dots until the next player's first dart", () => {
  const visits = [{ order: 1, isParticipant1: true, score: 100, numberOfDartsThrown: 3 }];
  assert.equal(lastVisitDarts(visits, 0, 1, 0), 3); // player 2 at the oche, no dart yet
  assert.equal(filled(dartPips(false, 0, 'pips', 3)), 3);
  assert.equal(lastVisitDarts(visits, 0, 1, 1), 0); // player 2's first dart: gone
  assert.equal(lastVisitDarts(visits, 1, 1, 0), 0); // only for whoever threw it
});

test('the visit card shows for three seconds after its score changes', async () => {
  const { cardLeft, CARD_MS } = await import('../src/lib/throw-marks.mjs');
  assert.equal(cardLeft('t', 'a', '', 1000), CARD_MS);
  assert.equal(cardLeft('t', 'a', '', 2500), CARD_MS - 1500);
  assert.equal(cardLeft('t', 'a', '', 5000), 0);
  assert.equal(cardLeft('t', 'b', '', 6000), CARD_MS); // a new visit brings it back
});
