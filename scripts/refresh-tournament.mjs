// Builds src/data/tournament.json: the PDC tournament in progress (or the most
// recent / next one). The Matches page also refreshes this live in the browser.
import { API, broadcasterFor, normaliseTournament, publishedDraw, fixtureStatsUrl, slimStats, timelineLegs, liveMatches } from '../src/lib/pdc.mjs';
import { get, getAll, readJson, writeJsonIfChanged, pool, today, withTrueDates, log } from './lib.mjs';

const OUT = new URL('../src/data/tournament.json', import.meta.url).pathname;
const t = today();
const year = Number(t.slice(0, 4));

const rows = [];
for (const season of [year - 1, year, year + 1]) rows.push(...(await getAll(API.tournaments, { seasonID: season }, 100)));
await withTrueDates(rows); // the PDC's event dates, corrected where its own matches disagree
const list = rows.map(r => ({ id: r.id, ...r.attributes })).filter(a => ['2', '3', '4'].includes(a.tournamentCategoryID) && !/qualifier|test/i.test(a.name));

const inScope = a => !!broadcasterFor(a);
const live = a => a.startDate <= t && a.endDate >= t;
const pick =
  list.find(a => live(a) && inScope(a)) ||
  list.find(a => live(a)) ||
  list
    .filter(a => inScope(a) && a.startDate > t)
    .sort((x, y) => x.startDate.localeCompare(y.startDate))
    .find(a => (Date.parse(a.startDate) - Date.parse(t)) / 864e5 <= 3) ||
  list.filter(a => inScope(a) && a.endDate < t).sort((x, y) => y.endDate.localeCompare(x.endDate))[0];

if (!pick) throw new Error('No tournament found');
/** @type {ReturnType<typeof normaliseTournament> & { draw?: any }} */
const tournament = normaliseTournament(await get(`${API.tournaments}${pick.id}`));

// The PDC can announce a draw days or weeks before its feed carries the fixtures.
// Until it does, show the published draw from src/data/draws/<id>.json.
if (!tournament.stages.some(s => s.fixtures.length)) {
  const published = await readJson(new URL(`../src/data/draws/${tournament.id}.json`, import.meta.url).pathname, null);
  if (published) {
    const ranked = (await readJson(new URL('../src/data/rankings.json', import.meta.url).pathname, { players: [] })).players;
    tournament.draw = publishedDraw(published, ranked);
    log(`draw: ${tournament.draw.matches.length} matches from src/data/draws/${tournament.id}.json (feed has no fixtures yet)`);
  }
}

// Averages and 180s for finished matches (kept from the last run once fetched).
// Official stats are kept once fetched; matches showing live figures keep checking for the official ones.
const prevStats = new Map(
  ((await readJson(OUT, null))?.tournament?.stages || [])
    .flatMap(s => s.fixtures)
    .filter(f => f.stats && !f.statsLive)
    .map(f => [f.id, f]),
);
const need = tournament.stages.flatMap(stage => stage.fixtures.filter(f => f.status !== 'upcoming').map(f => ({ f, sets: stage.sets })));
await pool(need, 6, async ({ f, sets }) => {
  const scoresKnown = f.s1 != null && f.s2 != null;
  if (!sets && scoresKnown) Object.assign(f, { legs: [Number(f.s1), Number(f.s2)] });

  const cached = f.status === 'result' ? prevStats.get(f.id) : null;
  if (cached) {
    if (sets && 'legs' in cached) Object.assign(f, { legs: cached.legs });
    f.stats = cached.stats;
    if ((!sets || 'legs' in cached) && f.stats.every(s => !s || ['t40', 't00', 'cs', 'ca'].every(key => key in s))) return;
  }
  try {
    const payload = await get(fixtureStatsUrl(f.id));
    const stats = slimStats(payload);
    // Null fields record that the timeline was checked even if it omitted the new figures.
    if (stats || cached) {
      f.stats = [0, 1].map(i => stats?.[i] ?? (cached?.stats[i] ? { t40: null, t00: null, cs: null, ca: null, ...cached.stats[i] } : null));
    }
    if (sets) Object.assign(f, { legs: timelineLegs(payload, f.status === 'result' && scoresKnown ? Number(f.s1) + Number(f.s2) : null) });
  } catch {
    /* stats are optional */
  }
});
const played = need.map(({ f }) => f);
// Until the PDC publishes them (often the next day), use the figures from its live scoring.
const gaps = played.filter(f => !f.stats);
if (gaps.length) {
  try {
    const live = await liveMatches(
      tournament.id,
      gaps.map(f => f.id),
    );
    for (const f of gaps) {
      const m = live.get(String(f.id));
      if (m?.stats) {
        f.stats = m.stats;
        f.statsLive = true;
      }
    }
  } catch (e) {
    log(`live stats unavailable: ${e.message}`);
  }
}
log(`stats: ${played.filter(f => f.stats && !f.statsLive).length} official, ${played.filter(f => f.statsLive).length} live, of ${need.length} matches`);

const next = list.filter(a => inScope(a) && a.startDate > tournament.end).sort((x, y) => x.startDate.localeCompare(y.startDate))[0];

const changed = await writeJsonIfChanged(
  OUT,
  {
    updatedAt: new Date().toISOString(),
    tournament,
    next: next
      ? { id: next.id, name: next.name.replace(/^\d{4}(\/\d{2,4})?\s+/, ''), start: next.startDate, end: next.endDate, broadcaster: broadcasterFor(next) }
      : null,
  },
  { stamp: 'updatedAt' },
);
log(`tournament: ${tournament.fullName} (${changed ? 'updated' : 'unchanged'})`);
