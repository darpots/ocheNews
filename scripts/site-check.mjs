// Checks the live site in a real browser, the way a visitor sees it. Tests and the
// build check the code; this catches a page that deployed but is broken: a script
// error, an empty table, the schedule stuck on "Loading", a broken link to a story.
//
//   node scripts/site-check.mjs [base URL]     (default: the live site)
//
// For each page, at desktop and phone width: it loads (HTTP 200), no script errors
// from our own code, and the content that should be there is there. Exits 1 with
// the problems listed. Needs Playwright (installed for the run, not a site dependency):
//   npm i --no-save playwright && npx playwright install --with-deps chromium
import { readFile } from 'node:fs/promises';

const ROOT = new URL('..', import.meta.url).pathname;
const BASE = (process.argv[2] || 'https://the-oche-mocha.vercel.app').replace(/\/$/, '');
const host = new URL(BASE).hostname;
const t = JSON.parse(await readFile(`${ROOT}src/data/tournament.json`, 'utf8')).tournament;

// What each page must show once its scripts have run: [selector, minimum count, what it means].
const PAGES = [
  ['home', '/', [['main h1, main h2', 1, 'headings'], ['a[href^="/news/"]', 1, 'links to news stories'], ['a[href^="/tournament/"]', 1, 'a link to the current event']]],
  ['event', `/tournament/${t.id}`, [['#board .fx, #board .empty:not(#loading)', 1, 'the schedule (matches or a message), not stuck loading'], ['#days button, #board .empty', 1, 'the day picker']]],
  ['rankings', '/rankings', [['.table .tr[data-player]', 100, 'at least 100 ranked players'], ['.seg', 3, 'the Live race / Official / Form buttons']]],
  ['player', '/players/luke-littler', [['h1', 1, 'the player name'], ['.kpis dd', 4, 'the headline numbers']]],
  ['news', '/news', [['a.lead, a.story', 3, 'at least three stories'], ['.chips .chip', 2, 'the filter']]],
  ['calendar', '/calendar', [['main a[href^="/tournament/"]', 5, 'events in the calendar']]],
];

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const problems = [];
let storyHref = null;
for (const [w, h, size] of [[1280, 900, 'desktop'], [390, 844, 'phone']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: size === 'phone' });
  const page = await ctx.newPage();
  let errors = [];
  // Only our own script errors count (third-party widgets and blocked trackers don't).
  page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
  page.on('console', m => { if (m.type() === 'error' && (m.location().url || '').includes(host)) errors.push(m.text().slice(0, 160)); });
  for (const [name, path, wants] of PAGES) {
    errors = [];
    const res = await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(e => ({ status: () => `failed (${e.message.split('\n')[0]})` }));
    if (res?.status() !== 200) { problems.push(`${name} (${size}): HTTP ${res?.status()}`); continue; }
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    for (const [sel, min, what] of wants) {
      const n = await page.locator(sel).count();
      if (n < min) problems.push(`${name} (${size}): expected ${what} (${sel}: found ${n}, want ${min}+)`);
    }
    if (name === 'news' && !storyHref) storyHref = await page.locator('a.lead').first().getAttribute('href').catch(() => null);
    for (const e of [...new Set(errors)]) problems.push(`${name} (${size}): script error: ${e}`);
    console.log(`${name} (${size}): checked`);
  }
  await ctx.close();
}
// The lead story opens and has its text.
if (storyHref) {
  const page = await browser.newPage();
  const res = await page.goto(BASE + storyHref, { waitUntil: 'domcontentloaded' });
  const paras = await page.locator('.article .text p').count();
  if (res?.status() !== 200 || paras < 2) problems.push(`story ${storyHref}: HTTP ${res?.status()}, ${paras} paragraphs`);
  else console.log('lead story: checked');
}
await browser.close();

if (problems.length) { console.log(`\nsite-check: ${problems.length} problem(s) on ${BASE}\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`\nsite-check: ${BASE} looks right`);
