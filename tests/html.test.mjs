import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, ukDate } from '../src/lib/html.mjs';

test('esc makes text safe for HTML and attributes', () => {
  assert.equal(esc(`<a href="x">Tom & 'Jerry'</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(180), '180');
});

test('ukDate gives the London date, across midnight and summer time', () => {
  assert.equal(ukDate('2026-12-01T23:30:00Z'), '2026-12-01');
  assert.equal(ukDate('2026-07-01T23:30:00Z'), '2026-07-02');
});
