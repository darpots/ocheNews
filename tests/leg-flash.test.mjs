import test from 'node:test';
import assert from 'node:assert/strict';
import { wonMatch } from '../src/lib/leg-flash.mjs';

test('legs play: first to the target wins', () => {
  const fmt = { sets: false, bestOf: 19 }; // first to 10
  assert.equal(wonMatch(10, 7, fmt), true);
  assert.equal(wonMatch(9, 7, fmt), false);
});

test('sets play: first to the target sets wins', () => {
  const fmt = { sets: true, bestOf: 13 }; // first to 7 sets
  assert.equal(wonMatch(7, 4, fmt), true);
  assert.equal(wonMatch(6, 4, fmt), false);
});

test('two clear: reaching the target is not enough without a two-leg lead', () => {
  const fmt = { sets: false, bestOf: 11, twoClear: true }; // first to 6, two clear
  assert.equal(wonMatch(6, 5, fmt), false);
  assert.equal(wonMatch(7, 5, fmt), true);
  assert.equal(wonMatch(6, 4, fmt), true);
});

test('no format known: never a match flash', () => {
  assert.equal(wonMatch(10, 0, null), false);
});
