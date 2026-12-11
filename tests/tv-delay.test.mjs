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

test('with a delay and no old history, a value waits until the delay has passed', () => {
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

test('history is restored on navigation, including updates still waiting to be saved', async () => {
  const store = new Map();
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  const globals = ['window', 'localStorage', 'sessionStorage'];
  const originals = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const window = new EventTarget();
  Object.defineProperties(globalThis, {
    window: { value: window, configurable: true },
    localStorage: { value: storage, configurable: true },
    sessionStorage: { value: storage, configurable: true },
  });
  try {
    storage.setItem('oche-tv-delay', '30000');
    /** @type {typeof import('../src/lib/tv-delay.mjs')} */
    const before = await import(new URL('../src/lib/tv-delay.mjs?page=before', import.meta.url).href);
    before.record('m:1', { legs: [0, 0] });
    clock += 40_000;
    before.record('m:1', { legs: [1, 0] });
    window.dispatchEvent(new Event('pagehide'));

    /** @type {typeof import('../src/lib/tv-delay.mjs')} */
    const after = await import(new URL('../src/lib/tv-delay.mjs?page=after', import.meta.url).href);
    assert.deepEqual(after.at('m:1'), { legs: [0, 0] });
    assert.equal(after.holdingFor('m:1'), 0);
    clock += 30_000;
    assert.deepEqual(after.at('m:1'), { legs: [1, 0] });
  } finally {
    globals.forEach((key, i) => {
      const original = originals[i];
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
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

test('delayed replay uses the observed darts and running score from the same visit', async () => {
  const { legFromTurns, matchAtTime } = await import('../src/lib/pdc.mjs');
  setDelay(30_000);
  const start = clock;
  const raw = { status: 'live', leg: 1, set: 1, legs: [0, 0], sets: [0, 0] };
  const turn = { globalTurnIndex: 1, scoringParticipant: 0, activeParticipant: 1, timestamp: start };
  const save = (dartsThrown, score) => {
    const leg = legFromTurns([{ ...turn, dartsThrown, score, isComplete: false }], 1, 1);
    record('pl:test:1:1', leg);
    return leg;
  };
  save(1, 481);
  clock += 1_000;
  const latest = save(2, 441);
  const play = (leg, due) => {
    const view = matchAtTime(raw, [leg], due, raw, () => at('pl:test:1:1', due));
    assert.ok(view);
    return view.legs[0];
  };
  assert.equal(play(latest, start - 1).dartsIn, 0);
  assert.equal(play(latest, start).dartsIn, 1);
  assert.equal(play(latest, start).running, 20);
  assert.equal(play(latest, clock).dartsIn, 2);
  assert.equal(play(latest, clock).running, 60);

  clock += 1_000;
  const finished = legFromTurns([{ ...turn, timestamp: clock, score: 401, turnScore: 100 }], 1, 1);
  assert.equal(play(finished, clock - 1).dartsIn, 2);
  const shown = play(finished, clock);
  assert.equal(shown.dartsIn, 0);
  assert.equal(shown.throwing, 1);
  assert.equal(shown.visits[0].remaining, 401);
});
