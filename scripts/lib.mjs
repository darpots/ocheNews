import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const UA = 'OcheNewsBot/1.0 (+https://ochenews.com; fan site data refresh)';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function get(url, { tries = 3, as = 'json', headers = {} } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept: as === 'json' ? 'application/json' : '*/*', ...headers },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return as === 'json' ? await res.json() : await res.text();
    } catch (e) {
      lastErr = e;
      await sleep(800 * (i + 1));
    }
  }
  throw lastErr;
}

/** Fetch every page of a JSON:API list endpoint. */
export async function getAll(base, params = {}, size = 200) {
  const out = [];
  for (let page = 1; page < 100; page++) {
    const qs = new URLSearchParams({ ...params, 'page.size': String(size), 'page.number': String(page) });
    const body = await get(`${base}?${qs}`);
    const rows = Array.isArray(body.data) ? body.data : [];
    out.push(...rows);
    if (rows.length < size || out.length >= (body.meta?.totalCount ?? Infinity)) break;
  }
  return out;
}

/**
 * A JSON file's contents, or `fallback` when it doesn't exist.
 * @param {string} path
 * @param {any} [fallback]
 * @returns {Promise<any>}
 */
export async function readJson(path, fallback = null) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Write JSON only when the content actually changed, so scheduled jobs don't
 * create no-op commits (and needless Vercel deploys).
 * `stamp` is a key whose value is ignored for the comparison (e.g. updatedAt).
 */
/** @param {string} path @param {any} data @param {{ stamp?: string }} [opts] */
export async function writeJsonIfChanged(path, data, { stamp } = {}) {
  const prev = await readJson(path);
  const strip = o => (o && stamp ? { ...o, [stamp]: undefined } : o);
  if (prev && JSON.stringify(strip(prev)) === JSON.stringify(strip(data))) return false;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(data, null, 1) + '\n');
  return true;
}

export async function pool(items, n, fn) {
  const results = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        results[k] = await fn(items[k], k);
      }
    }),
  );
  return results;
}

export const today = () => new Date().toISOString().slice(0, 10);
export const log = (...a) => console.log('[oche]', ...a);

/**
 * Correct the PDC's event dates in a tournament list (rows of attributes, or of
 * { id, attributes }) where they disagree with the events' own match dates (see
 * trueDates in src/lib/pdc.mjs). Only events with fixtures that end within the last
 * 60 days or start within 120 are looked at; each one's match dates are kept in
 * src/data/event-dates.json and read again every 6 hours (each run, once 6 hours old, until
 * they change). Mutates and returns rows.
 */
export async function withTrueDates(rows) {
  const { API, trueDates, fixtureDates } = await import('../src/lib/pdc.mjs');
  const FILE = new URL('../src/data/event-dates.json', import.meta.url).pathname;
  const cache = await readJson(FILE, {});
  const plus = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const attrs = r => r.attributes || r;
  const near = rows.filter(r => {
    const a = attrs(r);
    return a.fixtureCount > 0 && a.endDate >= plus(-60) && a.startDate <= plus(120);
  });
  const ids = [...new Set(near.map(r => String(r.id)))];
  const stale = ids.filter(id => !cache[id] || Date.now() - Date.parse(cache[id].at) > 6 * 3600e3);
  await pool(stale, 4, async id => {
    try {
      const d = fixtureDates((await get(API.tournaments + id)).data.attributes)
        .filter(Boolean)
        .map(x => String(x).slice(0, 10))
        .sort();
      const first = d[0] || null,
        last = d[d.length - 1] || null;
      // Unchanged dates leave the entry (and its old time) alone, so the file isn't
      // rewritten and the site isn't rebuilt just for a new timestamp. The price is
      // a re-read of that event on the next run, which is a single small request.
      if (cache[id]?.first === first && cache[id]?.last === last) return;
      cache[id] = { at: new Date().toISOString(), first, last };
    } catch {
      /* keep the feed's dates this time */
    }
  });
  let fixed = 0;
  for (const r of near) {
    const a = attrs(r),
      c = cache[String(r.id)];
    if (!c?.first) continue;
    const [s, e] = trueDates(a.startDate, a.endDate, [c.first, c.last]);
    if (s !== a.startDate || e !== a.endDate) {
      log(`dates: ${a.name} ${a.startDate}..${a.endDate} in the feed, ${s}..${e} by its matches`);
      a.startDate = s;
      a.endDate = e;
      fixed++;
    }
  }
  for (const id of Object.keys(cache)) if (!ids.includes(id) && Date.now() - Date.parse(cache[id].at) > 7 * 864e5) delete cache[id];
  await writeJsonIfChanged(FILE, cache);
  if (fixed) log(`dates: ${fixed} event(s) corrected from their match dates`);
  return rows;
}
