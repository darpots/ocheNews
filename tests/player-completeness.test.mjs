import test from 'node:test';
import assert from 'node:assert/strict';
import { completenessProblems } from '../scripts/player-completeness.mjs';

test('complete data has no problems', () => {
  assert.deepEqual(completenessProblems({ tourFailed: [], statsFailed: 0, statsTried: 400 }), []);
});

test('a few failed match stats out of many are tolerated (retried next run)', () => {
  assert.deepEqual(completenessProblems({ statsFailed: 5, statsTried: 10 }), []);
  assert.deepEqual(completenessProblems({ statsFailed: 20, statsTried: 2000 }), []);
});

test('too many failed match stats stop the totals', () => {
  assert.equal(completenessProblems({ statsFailed: 6, statsTried: 10 }).length, 1);
  assert.equal(completenessProblems({ statsFailed: 41, statsTried: 2000 }).length, 1);
});

test('any tournament with no results at all stops the totals', () => {
  const p = completenessProblems({ tourFailed: ['123 World Championship'] });
  assert.equal(p.length, 1);
  assert.match(p[0], /World Championship/);
});
