import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inlineScripts, sha256, allowedHashes } from '../scripts/check-csp.mjs';

test('finds inline scripts that run, not data blocks or external files', () => {
  const html = `<script>a()</script><script type="module">b()</script><script type="application/json">{"x":1}</script>
    <script type="application/ld+json">{}</script><script src="/x.js"></script><script type="module" src="/y.js"></script>`;
  assert.deepEqual(inlineScripts(html).scripts, ['a()', 'b()']);
});

test('finds inline event handlers', () => {
  assert.deepEqual(inlineScripts('<button onclick="x()">x</button><img src=a onerror=y()>').handlers, ['onclick', 'onerror']);
});

test('hashes match the CSP format', () => {
  // printf 'a()' | openssl dgst -sha256 -binary | base64
  assert.equal(sha256('a()'), "'sha256-qVpDBgj7bpq5hMAcGp3AOc79J3Y1Z4HvySTwKrWDoy4='");
});

test('the live CSP allows no inline script without a hash', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const csp = config.headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
  const scriptSrc = /script-src([^;]*)/.exec(csp)?.[1] || '';
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'|'unsafe-eval'/);
  assert.ok(allowedHashes(csp).size > 0);
});
