import test from 'node:test';
import assert from 'node:assert/strict';
import { dartPips } from '../src/lib/throw-marks.mjs';

const filled = html => (html.match(/class="in"/g) || []).length;

test('three darts in hand at the start of a visit, one fewer for each dart thrown', () => {
  assert.equal(filled(dartPips(true, 0)), 3);
  assert.equal(filled(dartPips(true, 1)), 2);
  assert.equal(filled(dartPips(true, 3)), 0);
  assert.match(dartPips(true, 2), /1 dart left/);
});

test('the player not throwing keeps the space but shows nothing', () => {
  assert.doesNotMatch(dartPips(false, 0), / on/);
  assert.match(dartPips(false, 0), /aria-hidden/);
});

test('the visit card shows for three seconds after its score changes', async () => {
  const { cardLeft, CARD_MS } = await import('../src/lib/throw-marks.mjs');
  assert.equal(cardLeft('t', 'a', '', 1000), CARD_MS);
  assert.equal(cardLeft('t', 'a', '', 2500), CARD_MS - 1500);
  assert.equal(cardLeft('t', 'a', '', 5000), 0);
  assert.equal(cardLeft('t', 'b', '', 6000), CARD_MS); // a new visit brings it back
});
