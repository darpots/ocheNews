// Exercise the stretched link with pointer clicks outside the link's text box.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://localhost:4331';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(new URL('/rankings', base).href);
  const ranking = page.locator('[data-rank-table] tbody tr:visible').first();
  const follow = ranking.locator('button[data-follow-row]');
  const rankingsUrl = page.url();
  await follow.click();
  await page.waitForFunction(button => button.getAttribute('aria-pressed') === 'true', await follow.elementHandle());
  assert.equal(page.url(), rankingsUrl, 'Following a player should keep the rankings page open');
  await follow.click();
  await page.waitForFunction(button => button.getAttribute('aria-pressed') === 'false', await follow.elementHandle());
  assert.equal(page.url(), rankingsUrl, 'Unfollowing a player should keep the rankings page open');

  async function checkRow(row, area, horizontalFraction = 0.5) {
    const link = row.locator('a');
    const href = await link.getAttribute('href');
    assert.match(href, /^\/players\//);
    await area.scrollIntoViewIfNeeded();
    const bounds = await area.boundingBox();
    const name = await link.boundingBox();
    assert.ok(bounds && name, 'The row and link should be visible');
    const x = bounds.x + bounds.width * horizontalFraction;
    const y = bounds.y + bounds.height / 2;
    assert.ok(x < name.x || x >= name.x + name.width || y < name.y || y >= name.y + name.height, 'Click should be outside the name link');
    await Promise.all([page.waitForURL(new URL(href, base).href), page.mouse.click(x, y)]);
  }

  // The left side of the prize-money cell is empty because the figure is right-aligned.
  await checkRow(ranking, ranking.locator('[data-money-out]'), 0.1);
  for (const selector of ['.lb__list li.lb__top', '.lb__list li:not(.lb__top)']) {
    await page.goto(new URL('/stats', base).href);
    const row = page.locator(selector).first();
    await checkRow(row, row.locator('strong'));
  }
  console.log('Rankings and stats rows navigate, and the follow star toggles without navigating.');
} finally {
  await browser.close();
}
