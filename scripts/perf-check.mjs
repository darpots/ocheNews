// Lab scores for the pages that matter most, so a change can't quietly make them slow or
// harder to use. Runs Lighthouse's mobile test (a mid-range phone on slow 4G, simulated)
// on each page and fails if any page misses a target. These are LAB figures: real visitors'
// numbers are in Vercel Speed Insights.
//
//   node scripts/perf-check.mjs [base URL] [--runs N]     (default: http://localhost:4321, median of 3 runs)
//
// Targets: Performance 90+, Accessibility 95+, LCP 2.5s or less, CLS 0.1 or less, TBT 200ms or less.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const runsAt = args.indexOf('--runs');
const RUNS = runsAt >= 0 ? Math.max(1, Number(args[runsAt + 1]) || 1) : 3;
const BASE = (args.find(a => /^https?:/.test(a)) || 'http://localhost:4321').replace(/\/$/, '');
const t = JSON.parse(await readFile(`${ROOT}src/data/tournament.json`, 'utf8')).tournament;

const PAGES = [
  '/',
  '/news',
  '/rankings',
  '/races',
  '/calendar',
  '/stats',
  '/play',
  '/h2h',
  `/tournament/${t.id}`,
  // Player pages: a licensed-and-PDC player and a long PDC studio shot (the hero picture is the LCP).
  '/players/luke-littler',
  '/players/gary-anderson',
  '/players/cam-crabtree',
];
const TARGET = { perf: 90, a11y: 95, lcp: 2500, cls: 0.1, tbt: 200 };

const { chromium } = await import('playwright');
const chrome = chromium.executablePath();
const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const problems = [];
const rows = [];
for (const path of PAGES) {
  const got = [];
  for (let i = 0; i < RUNS; i++) {
    const { stdout } = await run(
      'npx',
      [
        '--yes',
        'lighthouse@13',
        BASE + path,
        '--quiet',
        '--form-factor=mobile',
        '--throttling-method=simulate',
        '--only-categories=performance,accessibility',
        '--output=json',
        '--output-path=stdout',
        '--chrome-flags=--headless=new --no-sandbox',
      ],
      { env: { ...process.env, CHROME_PATH: chrome }, maxBuffer: 64 * 1024 * 1024 },
    );
    const r = JSON.parse(stdout);
    got.push({
      perf: Math.round(r.categories.performance.score * 100),
      a11y: Math.round(r.categories.accessibility.score * 100),
      lcp: Math.round(r.audits['largest-contentful-paint'].numericValue),
      cls: Math.round(r.audits['cumulative-layout-shift'].numericValue * 1000) / 1000,
      tbt: Math.round(r.audits['total-blocking-time'].numericValue),
    });
  }
  const m = Object.fromEntries(Object.keys(TARGET).map(k => [k, median(got.map(g => g[k]))]));
  rows.push([path, m]);
  if (m.perf < TARGET.perf) problems.push(`${path}: Performance ${m.perf} (want ${TARGET.perf}+)`);
  if (m.a11y < TARGET.a11y) problems.push(`${path}: Accessibility ${m.a11y} (want ${TARGET.a11y}+)`);
  if (m.lcp > TARGET.lcp) problems.push(`${path}: LCP ${(m.lcp / 1000).toFixed(1)}s (want ${TARGET.lcp / 1000}s or less)`);
  if (m.cls > TARGET.cls) problems.push(`${path}: CLS ${m.cls} (want ${TARGET.cls} or less)`);
  if (m.tbt > TARGET.tbt) problems.push(`${path}: TBT ${m.tbt}ms (want ${TARGET.tbt}ms or less)`);
  console.log(`${path}: perf ${m.perf} · a11y ${m.a11y} · LCP ${(m.lcp / 1000).toFixed(2)}s · CLS ${m.cls} · TBT ${m.tbt}ms`);
}

if (problems.length) {
  console.log(`\nperf-check: ${problems.length} below target on ${BASE} (lab, mobile, ${RUNS} run${RUNS > 1 ? 's' : ''})\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nperf-check: every page meets the targets on ${BASE} (lab, mobile)`);
