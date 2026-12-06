// News research for the newsdesk (the scheduled Claude routine writes the stories;
// see NEWSDESK.md). This script never writes a story itself. It:
//  1. Discovers recent darts stories from the PDC newsroom and outlet feeds.
//  2. Groups items covering the same story and drops ones already published
//     (same source URL, or same players + event within a few days).
//  3. Lists the latest player interviews from darts YouTube channels and new
//     equipment from the makers' feeds.
//  4. Deletes old reports (31 days; tournament round-ups are kept for 200 days
//     so tournament pages can show them).
// Usage: npm run news -- --dump=/tmp/research.json   (also writes -video and -gear files)
import { readdir, readFile, writeFile, unlink, mkdir } from 'node:fs/promises';
import { XMLParser } from 'fast-xml-parser';
import { get, log } from '../lib.mjs';
import { keyName } from '../../src/lib/pdc.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const DIR = `${ROOT}src/content/news/`;
const MAX_AGE_DAYS = 31;
const RECAP_MAX_AGE_DAYS = 200;
const LOOKBACK_HOURS = Number(process.env.NEWS_LOOKBACK_HOURS || 48);
const DUMP = process.argv.find(a => a.startsWith('--dump='))?.slice(7);

// News: PDC's own newsroom first (official announcements, match reports with
// post-match quotes), then the outlets. type: rss | atom | sitemap | pdc.
// Gear: equipment launches and retail news, kept separate so the newsdesk
// can keep them to a small share (see NEWSDESK.md).
const FEEDS = [
  { id: 'pdc', name: 'PDC', type: 'pdc', url: 'https://news.cms.web.gc.pdcservices.co.uk/v2/search?page.size=30&sort=publishedDateTime:desc' },
  { id: 'bbc', name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/darts/rss.xml' },
  { id: 'dartsnews', name: 'Dartsnews', url: 'https://dartsnews.com/sitemap/news.xml' }, // RSS, despite the address
  { id: 'dartsworld', name: 'Darts World', url: 'https://www.dartsworld.com/feed/' },
  { id: 'guardian', name: 'The Guardian', url: 'https://www.theguardian.com/sport/darts/rss' },
  { id: 'skysports', name: 'Sky Sports', url: 'https://www.skysports.com/rss/12288' },
  { id: 'espn', name: 'ESPN', url: 'https://www.espn.com/espn/rss/darts/news' },
  { id: 'onlinedarts', name: 'Online Darts', url: 'https://onlinedarts.com/feed/' },
  { id: 'dartsplanet', name: 'Darts Planet TV', url: 'https://dartsplanet.tv/feed/' },
  { id: 'dartscorner', name: 'Darts Corner', type: 'atom', gear: true, url: 'https://www.dartscorner.co.uk/blogs/news.atom' },
  { id: 'reddragon', name: 'Red Dragon Darts', type: 'atom', gear: true, url: 'https://www.reddragondarts.com/blogs/news.atom' },
  { id: 'reddragon-new', name: 'Red Dragon Darts (new products)', type: 'atom', gear: true, url: 'https://www.reddragondarts.com/collections/new.atom' },
  { id: 'winmau', name: 'Winmau', type: 'atom', gear: true, url: 'https://winmau.com/blogs/news.atom' },
  { id: 'harrows', name: 'Harrows', type: 'atom', gear: true, url: 'https://www.harrowsdarts.com/blogs/news.atom' },
  { id: 'mission', name: 'Mission Darts', type: 'atom', gear: true, url: 'https://missiondarts.com/blogs/news.atom' },
  { id: 'winmau-new', name: 'Winmau (new products)', type: 'atom', gear: true, url: 'https://winmau.com/collections/new.atom' },
];
// Player interviews on the day. Quotes from these are credited to the channel
// and the video is embedded in the story (see NEWSDESK.md, "Interviews").
const VIDEO = [
  { name: 'talkSPORT Darts', channel: 'UCPf18MfjKrv3GKW2Ha2D6KQ' },
  { name: 'Online Darts', channel: 'UCTDL4daMTst8SQr21XUon-g' },
];
// Betting odds, tips and "how to watch" pages are never news for us.
const NOT_NEWS = /\b(odds|betting tips?|tips|predictions?|how to watch|tv schedule|live stream)\b/i;

// Non-PDC circuits to leave out.
// (The Winmau World Masters is a PDC event since 2025, so it is not excluded.)
const EXCLUDE = /\b(wdf|bdo|lakeside|modus|mardle|women'?s world matchplay qualifier)\b/i;
const STOP = new Set(
  'the a an and or of to in on at for with from by as is are was were be been his her their its after before over into than this that it he she they we you vs v darts dart pdc says say said will can could has have had not but out up new first win wins won beat beats into how why what who when where just more'.split(
    ' ',
  ),
);

const strip = s =>
  String(s ?? '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&rsquo;|&lsquo;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const tokens = s =>
  new Set(
    keyName(s).length
      ? s
          .toLowerCase()
          .normalize('NFKD')
          .replace(/[^a-z0-9 ]/g, ' ')
          .split(/\s+/)
          .filter(w => w.length > 2 && !STOP.has(w))
      : [],
  );
const jaccard = (a, b) => {
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i || 1);
};
export const slugify = s =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70);

// ---- load published ------------------------------------------------------
await mkdir(DIR, { recursive: true });
const published = [];
const now = Date.now();
for (const f of await readdir(DIR)) {
  if (!f.endsWith('.json')) continue;
  const a = JSON.parse(await readFile(DIR + f, 'utf8'));
  if ((now - Date.parse(a.date)) / 864e5 > (a.kind === 'recap' ? RECAP_MAX_AGE_DAYS : MAX_AGE_DAYS)) {
    await unlink(DIR + f);
    log(`pruned ${f}`);
    continue;
  }
  published.push({ file: f, ...a });
}
const usedUrls = new Set(published.flatMap(a => a.sources.map(s => s.url)));

// Player surnames from the rankings help spot "same story" across outlets.
const rankings = JSON.parse(await readFile(`${ROOT}src/data/rankings.json`, 'utf8'));
const names = rankings.players.slice(0, 200).map(p => ({ full: p.name, last: p.name.split(' ').slice(-1)[0] }));
const entities = text => names.filter(n => new RegExp(`\\b${n.last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text)).map(n => n.full);

// ---- 1. discover -----------------------------------------------------------
const xml = new XMLParser({ ignoreAttributes: true, cdataPropName: false });
/** @type {any[]} */
const items = [];
// Every feed type as { title, summary, url, date }.
async function readFeed(feed) {
  if (feed.type === 'pdc') {
    const d = await get(feed.url);
    return (d.data || [])
      .map(x => x.attributes)
      .map(a => ({ title: a.postTitle, summary: a.postSummary || a.description || '', url: `https://www.pdc.tv${a.postSlug}`, date: a.publishedDateTime }));
  }
  const text = await get(feed.url, { as: 'text' });
  if (feed.type === 'atom') {
    // Atom keeps the link in an attribute, so parse with attributes kept.
    const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' }).parse(text);
    const href = l =>
      /** @type {any[]} */ ([])
        .concat(l ?? [])
        .map(x => (typeof x === 'string' ? x : x?.['@_href']))
        .find(Boolean);
    const txt = v => (typeof v === 'string' ? v : (v?.['#text'] ?? ''));
    return /** @type {any[]} */ ([])
      .concat(doc?.feed?.entry ?? [])
      .map(e => ({ title: txt(e.title), summary: txt(e.summary) || txt(e.content) || '', url: href(e.link) || txt(e.id), date: e.published || e.updated }));
  }
  const doc = xml.parse(text);
  if (feed.type === 'sitemap')
    return /** @type {any[]} */ ([])
      .concat(doc?.urlset?.url ?? [])
      .map(u => ({ title: u['news:news']?.['news:title'], summary: '', url: u.loc, date: u['news:news']?.['news:publication_date'] || u.lastmod }));
  return /** @type {any[]} */ ([])
    .concat(doc?.rss?.channel?.item ?? [])
    .map(it => ({ title: it.title, summary: it.description, url: it.link, date: it.pubDate || it['dc:date'] }));
}
/** @type {any[]} */
const gearItems = [];
for (const feed of FEEDS) {
  try {
    const list = await readFeed(feed);
    for (const it of list) {
      const date = Date.parse(it.date || '');
      const title = strip(it.title);
      const summary = strip(it.summary).slice(0, 600);
      const url = String(it.url || '').trim();
      if (!url || !title || !Number.isFinite(date)) continue;
      if ((now - date) / 36e5 > (feed.gear ? 7 * 24 : LOOKBACK_HOURS)) continue;
      if (EXCLUDE.test(`${title} ${summary}`) || NOT_NEWS.test(title)) continue;
      // Equipment and retail items go to their own list (a small share of the news).
      if (feed.gear) {
        if (!/look back in time|podcast/i.test(title)) gearItems.push({ source: feed.name, url, title, summary, date: new Date(date).toISOString() });
        continue;
      }
      const ents = entities(`${title} ${summary}`);
      if (feed.id === 'guardian' && !/darts|pdc/i.test(`${title} ${summary} ${url}`)) continue;
      items.push({ source: feed.name, url, title, summary, date: new Date(date).toISOString(), ents, tok: tokens(title) });
    }
    log(`${feed.name}: ${list.length} items`);
  } catch (e) {
    console.warn(`feed ${feed.name} failed: ${e.message}`);
  }
}

// ---- 2. cluster + dedupe --------------------------------------------------
/** @type {any[]} */
const clusters = [];
for (const it of items.sort((a, b) => a.date.localeCompare(b.date))) {
  const sharedEnts = c => c.ents.filter(e => it.ents.includes(e)).length;
  const match = clusters.find(
    c => jaccard(c.tok, it.tok) >= 0.34 || (it.ents.length && sharedEnts(c) >= Math.min(2, it.ents.length) && jaccard(c.tok, it.tok) >= 0.2),
  );
  if (match) {
    match.items.push(it);
    it.tok.forEach(t => match.tok.add(t));
    match.ents = [...new Set([...match.ents, ...it.ents])];
  } else clusters.push({ items: [it], tok: new Set(it.tok), ents: [...it.ents] });
}
const recent = published.filter(a => (now - Date.parse(a.date)) / 864e5 <= 5);
// A published story covers a candidate when the headlines are close, or when they
// share the players (two of them, or one plus some of the same words). Our data-led
// stories cite PDC match pages, not the outlets, so URLs alone miss them.
const lastName = n => n.split(' ').slice(-1)[0].toLowerCase();
function coveredBy(c) {
  for (const a of recent) {
    const words = tokens(a.headline + ' ' + a.standfirst + ' ' + (a.originalTitles || []).join(' '));
    const j = jaccard(words, c.tok);
    const shared = c.ents.filter(e => (a.players || []).some(p => lastName(p) === lastName(e))).length;
    if (j >= 0.4 || shared >= 2 || (shared >= 1 && j >= 0.15)) return a.slug;
  }
  return null;
}
const fresh = clusters.filter(c => !c.items.some(i => usedUrls.has(i.url)));
for (const c of fresh) c.coveredBy = coveredBy(c);
// Most-covered stories first.
fresh.sort((a, b) => Number(!!a.coveredBy) - Number(!!b.coveredBy) || b.items.length - a.items.length || b.items[0].date.localeCompare(a.items[0].date));
log(
  `${items.length} items -> ${clusters.length} stories -> ${fresh.filter(c => !c.coveredBy).length} new, ${fresh.filter(c => c.coveredBy).length} already covered`,
);

// ---- 3. interviews --------------------------------------------------------
/** @type {any[]} */
const videos = [];
for (const v of VIDEO) {
  try {
    const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' }).parse(
      await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${v.channel}`, { as: 'text' }),
    );
    for (const e of /** @type {any[]} */ ([]).concat(doc?.feed?.entry ?? [])) {
      const date = Date.parse(e.published);
      if (!Number.isFinite(date) || (now - date) / 36e5 > LOOKBACK_HOURS) continue;
      const title = strip(e.title);
      if (/\blive\b|🔴|lounge|podcast|qualifier|reviews?|first look|unboxing/i.test(title)) continue; // shows, streams and gear reviews
      const used = usedUrls.has(`https://www.youtube.com/watch?v=${e['yt:videoId']}`);
      videos.push({
        channel: v.name,
        id: e['yt:videoId'],
        url: `https://www.youtube.com/watch?v=${e['yt:videoId']}`,
        title,
        description: strip(e['media:group']?.['media:description']).slice(0, 800),
        published: new Date(date).toISOString(),
        players: entities(title),
        alreadyUsed: used,
      });
    }
    log(`${v.name}: ${videos.filter(x => x.channel === v.name).length} recent videos`);
  } catch (e) {
    console.warn(`videos ${v.name} failed: ${e.message}`);
  }
}

// ---- 4. research files -----------------------------------------------------
/** @type {any[]} */
const research = [];
for (const c of fresh)
  research.push({
    coveredBy: c.coveredBy,
    players: c.ents,
    items: c.items.slice(0, 3).map(it => ({ outlet: it.source, url: it.url, title: it.title, published: it.date, summary: it.summary })),
  });
for (const c of fresh.slice(0, 12)) log(`${c.coveredBy ? 'covered' : 'NEW'}: ${c.items[0].title} (${c.items.length} source${c.items.length > 1 ? 's' : ''})`);
if (DUMP) {
  // Full text for the best-covered stories (the rest keep their summaries).
  for (const r of research.filter(r => !r.coveredBy).slice(0, 12)) for (const it of r.items) it.text = await sourceText(it.url);
  await writeFile(DUMP, JSON.stringify(research, null, 1));
  const base = DUMP.replace(/\.json$/, '');
  await writeFile(`${base}-video.json`, JSON.stringify(videos, null, 1));
  await writeFile(`${base}-gear.json`, JSON.stringify(gearItems, null, 1));
  log(`research: ${research.length} stories, ${videos.length} interviews, ${gearItems.length} equipment items -> ${base}*.json`);
}
log(`done: ${fresh.filter(c => !c.coveredBy).length} new candidate stories`);

async function sourceText(url) {
  try {
    let html = await get(url, { as: 'text', tries: 1 });
    html = html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] || html;
    const paras = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m => strip(m[1])).filter(p => p.length > 60);
    return paras.join('\n').slice(0, 5000);
  } catch {
    return '';
  }
}
