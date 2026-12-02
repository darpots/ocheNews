import test from 'node:test';
import assert from 'node:assert/strict';
import { h2hSummary, renderH2H } from '../src/lib/h2h.mjs';

const g = (w, date) => ({ w, s: [w === 0 ? 6 : 3, w === 1 ? 6 : 3], startDate: date, tournament: { name: 'Players Championship 1' } });

test('summary counts meetings and draws, and says when only the last six are listed', () => {
  assert.equal(h2hSummary([]), '');
  assert.equal(h2hSummary([g(0, '2026-01-01')]), '1 previous meeting in PDC events');
  assert.equal(h2hSummary([...Array(7)].map(() => g(-1, '2026-01-01'))), '7 previous meetings in PDC events · 7 drawn · last 6 below');
});

test('no meetings: says so, with the names made safe', () => {
  assert.match(renderH2H([], ['<b>A</b>', 'B']), /&lt;b&gt;A&lt;\/b&gt; and B haven't met/);
});

test('wins are counted each side and the leader is highlighted', () => {
  const html = renderH2H([g(0, '2026-03-01'), g(0, '2026-02-01'), g(1, '2026-01-01')], ['Ann', 'Bob']);
  assert.match(html, /poster-num lead">2<\/b><span>Ann/);
  assert.match(html, /poster-num">1<\/b><span>Bob/);
});
