import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionOf, SECTIONS } from '../src/lib/news-sections.mjs';

test('every story lands in one of the fixed sections', () => {
  assert.equal(sectionOf({ kind: 'morning' }), 'Results');
  assert.equal(sectionOf({ kind: 'preview' }), 'Previews');
  assert.equal(sectionOf({ kind: 'gear' }), 'Equipment');
  assert.equal(sectionOf({ kind: 'movers' }), 'Rankings');
  assert.equal(sectionOf({ kind: 'report', tags: ['Order of Merit'] }), 'Rankings');
  assert.equal(sectionOf({ kind: 'report' }), 'News');
  assert.equal(sectionOf({}), 'News');
  for (const k of ['report', 'recap', 'match-report', 'preview', 'analysis', 'gear', 'feature']) assert.ok(SECTIONS.includes(sectionOf({ kind: k })));
});

test('a story with an embedded interview is in Interviews, whatever its kind', () => {
  assert.equal(sectionOf({ kind: 'report', video: { id: 'x' } }), 'Interviews');
  assert.equal(sectionOf({ kind: 'match-report', tags: ['Interview'] }), 'Interviews');
});
