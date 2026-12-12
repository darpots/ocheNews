// Checks the live site in a real browser, the way a visitor sees it. Tests and the
// build check the code; this catches a page that deployed but is broken: a script
// error, an empty table, the schedule stuck on "Loading", a broken link to a story.
//
//   node scripts/site-check.mjs [base URL]     (default: the live site)
//
// For each page, at desktop and phone width: it loads (HTTP 200), no script errors
// from our own code, the content that should be there is there, nothing is wider than
// the screen, player pictures are framed head-first, and an automatic
// accessibility scan (axe, WCAG 2.2 A and AA rules) finds no serious or critical problems. Exits 1 with
// the problems listed. Needs Playwright's browser: npx playwright install --with-deps chromium
import { readFile } from 'node:fs/promises';

const ROOT = new URL('..', import.meta.url).pathname;
const BASE = (process.argv[2] || 'https://ochenews.com').replace(/\/$/, '');
const host = new URL(BASE).hostname;
const t = JSON.parse(await readFile(`${ROOT}src/data/tournament.json`, 'utf8')).tournament;

// What each page must show once its scripts have run: [selector, minimum count, what it means].
/** @type {[name: string, path: string, wants: [selector: string, min: number, what: string][]][]} */
const PAGES = [
  [
    'home',
    '/',
    [
      ['main h1, main h2', 1, 'headings'],
      ['a[href^="/news/"]', 1, 'links to news stories'],
      ['a[href^="/tournament/"]', 1, 'a link to the current event'],
    ],
  ],
  [
    'event',
    `/tournament/${t.id}`,
    [
      ['#board .fx, #board .empty:not(#loading)', 1, 'the schedule (matches or a message), not stuck loading'],
      ['#days button, #board .empty', 1, 'the day picker'],
    ],
  ],
  [
    'rankings',
    '/rankings',
    [
      ['[data-rank-table] tbody tr[data-id]', 100, 'at least 100 ranked players'],
      ['[data-rank-view] input', 2, 'the Live race / Official switch'],
    ],
  ],
  [
    'player',
    '/players/luke-littler',
    [
      ['h1', 1, 'the player name'],
      ['.profile__keys dd', 4, 'the headline numbers'],
    ],
  ],
  [
    'news',
    '/news',
    [
      ['.story a[href^="/news/"]', 3, 'at least three stories'],
      ['.news-filter [data-tag]', 2, 'the filter'],
    ],
  ],
  // A licensed cut-out only and a long PDC studio shot: both framed head-first like Littler's.
  ['player (studio shot)', '/players/gary-anderson', [['.profile__figure img', 1, 'the player picture']]],
  ['player (long studio shot)', '/players/cam-crabtree', [['.profile__figure img', 1, 'the player picture']]],
  ['calendar', '/calendar', [['main a[href^="/tournament/"]', 5, 'events in the calendar']]],
  [
    'races',
    '/races',
    [
      ['[role=tablist] [role=tab]', 5, 'all five qualification races'],
      ['.panel:not([hidden]) .row', 20, 'the chosen race table'],
    ],
  ],
];

const { chromium } = await import('playwright');
const { default: AxeBuilder } = await import('@axe-core/playwright');
const browser = await chromium.launch();
const problems = [];
let storyHref = null;
for (const [w, h, size] of /** @type {[number, number, string][]} */ ([
  [1280, 900, 'desktop'],
  [390, 844, 'phone'],
])) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: size === 'phone' });
  const page = await ctx.newPage();
  let errors = [];
  // Only our own script errors count (third-party widgets and blocked trackers don't).
  page.on('pageerror', e => errors.push(e.message.split('\n')[0]));
  // Files our own site fails to serve. Vercel's analytics scripts only exist on Vercel, so
  // they're expected to be missing when checking a local copy.
  page.on('response', r => {
    const u = new URL(r.url());
    if (r.status() >= 400 && u.hostname === new URL(BASE).hostname && !u.pathname.startsWith('/_vercel/'))
      errors.push(`missing file ${u.pathname} (HTTP ${r.status()})`);
  });
  page.on('console', m => {
    if (/^Failed to load resource/.test(m.text())) return; // reported with its address by the response check above
    if (m.type() === 'error' && (m.location().url || '').includes(host)) errors.push(m.text().slice(0, 160));
  });
  for (const [name, path, wants] of PAGES) {
    errors = [];
    const res = await page
      .goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 45_000 })
      .catch(e => ({ status: () => `failed (${e.message.split('\n')[0]})` }));
    if (res?.status() !== 200) {
      problems.push(`${name} (${size}): HTTP ${res?.status()}`);
      continue;
    }
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    for (const [sel, min, what] of wants) {
      const n = await page.locator(sel).count();
      if (n < min) problems.push(`${name} (${size}): expected ${what} (${sel}: found ${n}, want ${min}+)`);
    }
    // Layout: nothing wider than the screen (a phone browser zooms the whole page out to fit
    // it, which pushes the fixed tab bar and its Menu button off the bottom of the screen).
    // (Compared with the real screen size: on a phone the layout viewport itself grows to fit.)
    const wide = await page.evaluate(w => document.documentElement.scrollWidth - w, w);
    if (wide > 1) problems.push(`${name} (${size}): page is ${wide}px wider than the screen`);
    if (size === 'phone') {
      const menu = await page.evaluate(
        ([w, h]) => {
          const r = document.querySelector('.tabbar [data-v2-dialog="v2-menu"]')?.getBoundingClientRect();
          return r ? r.bottom <= h + 1 && r.right <= w + 1 : null;
        },
        [w, h],
      );
      if (menu === false) problems.push(`${name} (${size}): the Menu button is off screen`);
    }
    // Player pictures: the PDC studio shot whenever there is one, at the same scale for every
    // player, with the head inside the frame (not cut off at the top).
    if (path.startsWith('/players/')) {
      const fig = await page.evaluate(() => {
        const f = document.querySelector('.profile__figure'),
          i = f?.querySelector('img');
        if (!f || !i) return null;
        const fr = f.getBoundingClientRect(),
          ir = i.getBoundingClientRect();
        return { src: i.currentSrc || i.src, studio: i.classList.contains('studio'), width: Math.round(ir.width), headroom: Math.round(ir.top - fr.top) };
      });
      const key = path.split('/').pop()?.replace(/-/g, '') ?? '';
      const hasPdc = await readFile(`${ROOT}public/cutouts/${key}-pdc-400.webp`).then(
        () => true,
        () => false,
      );
      if (!fig) problems.push(`${name} (${size}): no player picture`);
      else {
        if (hasPdc && !fig.src.includes('-pdc-')) problems.push(`${name} (${size}): uses ${fig.src.split('/').pop()}, not the PDC studio shot`);
        if (fig.studio && fig.headroom < 0) problems.push(`${name} (${size}): the picture's top is cut off by ${-fig.headroom}px`);
        const want = size === 'phone' ? 230 : 400;
        if (fig.studio && Math.abs(fig.width - want) > 2) problems.push(`${name} (${size}): studio shot is ${fig.width}px wide, want ${want}px`);
      }
    }
    // Accessibility: serious and critical problems only (the scan finds about a third of
    // real issues; a keyboard-only pass by a person finds the rest).
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    for (const v of axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical'))
      problems.push(`${name} (${size}): accessibility: ${v.help} (${v.id}, ${v.nodes.length}× e.g. ${v.nodes[0]?.target.join(' ')})`);
    if (name === 'news' && !storyHref)
      storyHref = await page
        .locator('.story--lead a[href^="/news/"]')
        .first()
        .getAttribute('href')
        .catch(() => null);
    for (const e of [...new Set(errors)]) problems.push(`${name} (${size}): script error: ${e}`);
    console.log(`${name} (${size}): checked`);
  }
  await ctx.close();
}
// The lead story opens and has its text.
if (storyHref) {
  const page = await browser.newPage();
  const res = await page.goto(BASE + storyHref, { waitUntil: 'domcontentloaded' });
  const paras = await page.locator('.article__body p').count();
  if (res?.status() !== 200 || paras < 2) problems.push(`story ${storyHref}: HTTP ${res?.status()}, ${paras} paragraphs`);
  else console.log('lead story: checked');
}
await browser.close();

// Data freshness, separate from whether the jobs "succeeded": a job can finish green while
// keeping old data (the form ratings step falls back to the last file on failure). The daily
// player refresh rewrites elo.json, so more than two days old means the data has stalled.
/** @type {[file: string, hours: number, what: string][]} */
const FRESH = [['elo.json', 48, 'form ratings (daily player refresh)']];
for (const [file, hours, what] of FRESH) {
  const at = Date.parse(JSON.parse(await readFile(`${ROOT}src/data/${file}`, 'utf8')).updatedAt);
  const age = (Date.now() - at) / 36e5;
  if (!(age <= hours)) problems.push(`stale data: ${what} last updated ${Number.isFinite(age) ? Math.round(age) + ' hours ago' : 'never'} (limit ${hours}h)`);
}

if (problems.length) {
  console.log(`\nsite-check: ${problems.length} problem(s) on ${BASE}\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`\nsite-check: ${BASE} looks right`);
