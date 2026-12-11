// The Content-Security-Policy (vercel.json) runs no inline script unless its sha256 hash
// is listed. After a build this finds every inline script in dist/ and fails if one isn't
// allowed, so a change to one of them can't ship and silently stop working.
//
//   node scripts/check-csp.mjs          check (runs after every build: npm run build)
//   node scripts/check-csp.mjs --write  put the current hashes into vercel.json
//
// JSON data blocks (type="application/json", "application/ld+json") are never run, so
// they need no hash. Inline event handlers (onclick="…") are not allowed at all.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const CONFIG = join(ROOT, 'vercel.json');

/** Inline scripts the browser would run, and inline event handlers, in one HTML page. */
export function inlineScripts(html) {
  const scripts = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, body] = m;
    if (/\ssrc\s*=/i.test(attrs)) continue;
    const type = /\stype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    if (type && !['module', 'text/javascript', 'application/javascript'].includes(type)) continue;
    scripts.push(body);
  }
  const handlers = [...html.matchAll(/<[a-z][^>]*\s(on[a-z]+)\s*=/gi)].map(m => m[1]);
  return { scripts, handlers };
}

export const sha256 = text => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/** The hashes a script-src directive allows. */
export const allowedHashes = csp => new Set((/script-src([^;]*)/.exec(csp)?.[1] || '').match(/'sha256-[^']+'/g) || []);

async function htmlFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await htmlFiles(p)));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const config = JSON.parse(await readFile(CONFIG, 'utf8'));
  const header = config.headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy');
  const found = new Map(); // hash -> first page using it
  const problems = [];
  for (const f of await htmlFiles(DIST)) {
    const { scripts, handlers } = inlineScripts(await readFile(f, 'utf8'));
    for (const s of scripts) if (!found.has(sha256(s))) found.set(sha256(s), f.slice(DIST.length));
    for (const h of handlers) problems.push(`${f.slice(DIST.length)}: inline ${h}= handler (move it into a script)`);
  }
  if (process.argv.includes('--write')) {
    header.value = header.value.replace(/script-src[^;]*/, `script-src 'self' ${[...found.keys()].join(' ')} https://va.vercel-scripts.com`);
    await writeFile(CONFIG, JSON.stringify(config, null, 2) + '\n');
    console.log(`check-csp: wrote ${found.size} script hashes to vercel.json`);
  } else {
    const allowed = allowedHashes(header.value);
    for (const [h, page] of found)
      if (!allowed.has(h)) problems.push(`${page}: inline script ${h} is not in the CSP (run: node scripts/check-csp.mjs --write)`);
    for (const h of allowed) if (!found.has(h)) console.warn(`check-csp: ${h} is allowed but no page uses it`);
  }
  if (/script-src[^;]*'unsafe-(inline|eval)'/.test(header.value)) problems.push("script-src allows 'unsafe-inline' or 'unsafe-eval'");
  if (problems.length) {
    console.error(`check-csp: ${problems.length} problem(s)\n- ${[...new Set(problems)].join('\n- ')}`);
    process.exit(1);
  }
  console.log(`check-csp: ${found.size} inline scripts, all allowed by their hash`);
}
