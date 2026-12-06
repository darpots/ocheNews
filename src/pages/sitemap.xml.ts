// Sitemap for search engines: every page worth finding in a search. Pages that are empty
// until a script fills them, or personal to each visitor (match centre, My Oche), are left out.
// lastmod is the day a page's content last really changed, never simply "today": Google
// ignores the dates of a site that marks everything as changed on every build.
// (changefreq and priority are left out too: Google ignores them.)
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import calendar from '../data/calendar.json';
import data from '../data/tournament.json';
import rankings from '../data/rankings.json';
import { rankedProfiles } from '../lib/players';

const day = (d?: string | null) => (d ? String(d).slice(0, 10) : undefined);
const latest = (...ds: (string | null | undefined)[]) => ds.map(day).filter(Boolean).sort().pop();

export const GET: APIRoute = async ({ site }) => {
  const u = (p: string) => new URL(p, site).href;
  const stories = (await getCollection('news')).map(n => n.data);
  const newsDay = latest(...stories.map(s => s.updated || s.date));
  const rankDay = day(rankings.changedAt);
  const t = data.tournament as { id: string | number };
  const rows: { loc: string; lastmod?: string }[] = [
    { loc: u('/'), lastmod: latest(newsDay, day(data.updatedAt)) },
    { loc: u('/news'), lastmod: newsDay },
    { loc: u('/calendar') },
    { loc: u('/rankings'), lastmod: rankDay },
    { loc: u('/stats'), lastmod: rankDay },
    { loc: u('/records') },
    { loc: u('/h2h') },
    { loc: u('/world-championship') },
    { loc: u('/play') },
    { loc: u('/play/predictor') },
    { loc: u('/play/guess') },
    { loc: u('/play/checkout') },
    { loc: u('/about') },
    { loc: u('/privacy') },
    { loc: u('/credits') },
  ];
  // Events: the current one changes with every refresh; a finished one on its last day; one to come, no date.
  const today = new Date().toISOString().slice(0, 10);
  rows.push({ loc: u(`/tournament/${t.id}`), lastmod: day(data.updatedAt) });
  for (const e of calendar.events as { id: string | number; end?: string }[])
    if (String(e.id) !== String(t.id)) rows.push({ loc: u(`/tournament/${e.id}`), lastmod: e.end && e.end < today ? day(e.end) : undefined });
  // Players: their last match, or the last ranking update, whichever is later.
  for (const { profile } of rankedProfiles()) rows.push({ loc: u(`/players/${profile.slug}`), lastmod: latest(profile.history?.[0]?.date, rankDay) });
  for (const s of stories) rows.push({ loc: u(`/news/${s.slug}`), lastmod: day(s.updated || s.date) });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.map(r => `  <url><loc>${r.loc}</loc>${r.lastmod ? `<lastmod>${r.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
