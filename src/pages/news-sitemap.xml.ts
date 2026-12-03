// Google News sitemap: the stories from the last two days, which is all Google News reads.
// The site rebuilds through the day, so this list stays current.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { SITE } from '../lib/site.mjs';
import { esc } from '../lib/html.mjs';

const TWO_DAYS = 2 * 24 * 60 * 60 * 1000;

export const GET: APIRoute = async ({ site }) => {
  const since = Date.now() - TWO_DAYS;
  const items = (await getCollection('news'))
    .map(n => n.data)
    .filter(s => new Date(s.date).getTime() >= since)
    .sort((a, b) => b.date.localeCompare(a.date));
  const link = (p: string) => new URL(p, site).href;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items
  .map(
    s => `  <url>
    <loc>${link(`/news/${s.slug}`)}</loc>
    <news:news>
      <news:publication><news:name>${esc(SITE.name)}</news:name><news:language>en</news:language></news:publication>
      <news:publication_date>${new Date(s.date).toISOString()}</news:publication_date>
      <news:title>${esc(s.headline)}</news:title>
    </news:news>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
