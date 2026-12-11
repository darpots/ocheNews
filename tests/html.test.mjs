import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, ukDate, jsonForScript } from '../src/lib/html.mjs';

test('esc makes text safe for HTML and attributes', () => {
  assert.equal(esc(`<a href="x">Tom & 'Jerry'</a>`), '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(180), '180');
});

test('ukDate gives the London date, across midnight and summer time', () => {
  assert.equal(ukDate('2026-12-01T23:30:00Z'), '2026-12-01');
  assert.equal(ukDate('2026-07-01T23:30:00Z'), '2026-07-02');
});

test('jsonForScript keeps data inside its <script> element and round-trips', () => {
  const nasty = { name: '</script><img src=x onerror=alert(1)>', note: 'A & B <!-- x -->', sep: '\u2028\u2029' };
  const out = jsonForScript(nasty);
  assert.ok(!/[<>&\u2028\u2029]/.test(out), out);
  assert.deepEqual(JSON.parse(out), nasty);
  assert.equal(jsonForScript(undefined), 'null');
});

// Regression guard: raw JSON.stringify must never be fed into set:html or a <script> template again.
test('no page embeds raw JSON.stringify output in HTML', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = d => readdirSync(d).flatMap(f => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const bad = walk('src')
    .filter(f => /\.(astro|ts|mjs)$/.test(f))
    .flatMap(f =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((l, i) => [f, i + 1, l]),
    )
    .filter(([, , l]) => /set:html=\{JSON\.stringify|<script[^>]*>\$\{JSON\.stringify/.test(l));
  assert.deepEqual(
    bad.map(([f, n]) => `${f}:${n}`),
    [],
  );
});
