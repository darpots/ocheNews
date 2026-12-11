import test from 'node:test';
import assert from 'node:assert/strict';
import { record, at, setDelay, holdingFor } from '../src/lib/tv-delay.mjs';

let clock = Date.parse('2026-12-02T20:00:00Z');
const realNow = Date.now;
Date.now = () => clock;
test.after(() => {
  Date.now = realNow;
  setDelay(0);
});

test('with no delay, the latest value shows straight away', () => {
  setDelay(0);
  record('a', { legs: [0, 0] });
  assert.deepEqual(at('a'), { legs: [0, 0] });
});

test('with a delay, a page that has just opened shows nothing live until the delay has passed', () => {
  setDelay(30_000);
  record('b', { legs: [2, 1] });
  assert.equal(at('b'), undefined, 'the score we hold is ahead of the TV');
  assert.equal(holdingFor('b'), 30_000);
  clock += 29_000;
  assert.equal(at('b'), undefined);
  clock += 1_000;
  assert.deepEqual(at('b'), { legs: [2, 1] });
  assert.equal(holdingFor('b'), 0);
});

test('once history is old enough, values come through `delay` behind', () => {
  setDelay(30_000);
  record('c', { legs: [0, 0] });
  clock += 40_000;
  record('c', { legs: [1, 0] });
  assert.deepEqual(at('c'), { legs: [0, 0] }, 'the new leg is not on TV yet');
  clock += 30_000;
  assert.deepEqual(at('c'), { legs: [1, 0] });
});
