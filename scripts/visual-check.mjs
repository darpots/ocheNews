// Before-and-after screenshots for code-library updates (see MAINTENANCE.md, section 5).
// Tests and the build catch broken code; this catches a page that still builds but
// looks different (spacing, fonts, a menu that moved).
//
//   node scripts/visual-check.mjs shoot <dir>          screenshots of the built site (dist/)
//   node scripts/visual-check.mjs compare <before> <after>
//
// Pages: home, the current event, rankings, a player, the news page and the latest
// story, each at desktop and phone width. Only localhost is reachable while shooting
// (live PDC feeds, fonts and analytics from elsewhere are blocked) and animations are
// off, so two shots of the same site match. `compare` lists every page whose pixels
// differ by more than 0.5% and exits 1 if there are any.
// Needs Playwright's browser: npx playwright install --with-deps chromium
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = 4329;
const LIMIT = 0.005;
const [mode, a, b] = process.argv.slice(2);

async function pages() {
  const t = JSON.parse(await readFile(`${ROOT}src/data/tournament.json`, 'utf8')).tournament;
  const news = (await readdir(`${ROOT}src/content/news`))
    .filter(f => f.endsWith('.json'))
    .sort()
    .pop();
  const story = news && JSON.parse(await readFile(`${ROOT}src/content/news/${news}`, 'utf8')).slug;
  return [
    ['home', '/'],
    ['event', `/tournament/${t.id}`],
    ['rankings', '/rankings'],
    ['player', '/players/luke-littler'],
    ['news', '/news'],
    ...(story ? [['story', `/news/${story}`]] : []),
  ];
}

async function shoot(dir) {
  if (!existsSync(`${ROOT}dist/index.html`)) throw new Error('build the site first (npm run build)');
  const { chromium } = await import('playwright');
  await mkdir(dir, { recursive: true });
  const server = spawn('npx', ['astro', 'preview', '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) {
      try {
        await fetch(`http://localhost:${PORT}/`);
        break;
      } catch {
        await new Promise(r => setTimeout(r, 500));
      }
    }
    const browser = await chromium.launch();
    for (const [w, h, size] of /** @type {[number, number, string][]} */ ([
      [1280, 900, 'desktop'],
      [390, 844, 'phone'],
    ])) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce', colorScheme: 'dark', isMobile: size === 'phone' });
      await ctx.route('**/*', r => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
      // The same "random" picks every time (the homepage spotlight player, etc.).
      await ctx.addInitScript(() => {
        let s = 42;
        Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      });
      const page = await ctx.newPage();
      for (const [name, path] of await pages()) {
        await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'networkidle' });
        await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' });
        // Load every lazy image, then wait for them all to finish.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            scrollTo(0, y);
            await new Promise(r => setTimeout(r, 60));
          }
          scrollTo(0, 0);
        });
        await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${dir}/${name}-${size}.png`, fullPage: true });
        console.log(`shot ${name} (${size})`);
      }
      await ctx.close();
    }
    await browser.close();
  } finally {
    server.kill();
  }
}

async function compare(before, after) {
  const bad = [];
  for (const f of (await readdir(before)).filter(f => f.endsWith('.png'))) {
    if (!existsSync(`${after}/${f}`)) {
      bad.push(`${f}: missing after the update`);
      continue;
    }
    const [x, y] = await Promise.all([before, after].map(d => sharp(`${d}/${f}`).raw().toBuffer({ resolveWithObject: true })));
    if (x.info.width !== y.info.width || x.info.height !== y.info.height) {
      bad.push(`${f}: size changed ${x.info.width}×${x.info.height} → ${y.info.width}×${y.info.height}`);
      continue;
    }
    let diff = 0;
    const ch = x.info.channels;
    for (let i = 0; i < x.data.length; i += ch) {
      if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 30) diff++;
    }
    const share = diff / (x.info.width * x.info.height);
    console.log(`${f}: ${(share * 100).toFixed(2)}% different`);
    if (share > LIMIT) bad.push(`${f}: ${(share * 100).toFixed(2)}% of pixels changed`);
  }
  if (bad.length) {
    console.log(`\nvisual-check: ${bad.length} page(s) changed\n- ${bad.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nvisual-check: no visible changes');
}

if (mode === 'shoot' && a) await shoot(a);
else if (mode === 'compare' && a && b) await compare(a, b);
else {
  console.error('usage: visual-check.mjs shoot <dir> | compare <before> <after>');
  process.exit(1);
}
