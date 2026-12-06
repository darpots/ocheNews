// Builds src/data/lists.json: the other PDC ranking lists (ProTour, Players
// Championship, European Tour, Women's Series), the Women's Series results and
// the Q-School Tour Card tracker. Feeds /rankings/protour, /races, /women and
// /q-school.
import { API, normaliseRankings, normaliseTournament } from '../src/lib/pdc.mjs';
import { get, getAll, readJson, writeJsonIfChanged, today, log } from './lib.mjs';
import { qschoolSummary } from './qschool.mjs';

const OUT = new URL('../src/data/lists.json', import.meta.url).pathname;
const TOURNAMENTS = API.tournaments;
const prev = await readJson(OUT, {});
const year = Number(today().slice(0, 4));

/** A ranking list; a season list falls back to last year's until this year's exists. */
async function list(id, seasonal = true) {
  for (const y of seasonal ? [year, year - 1] : [null]) {
    const key = seasonal ? `${id}${y}` : id;
    try {
      const players = normaliseRankings(await get(`${API.rankings}${key}?page.size=500`, { tries: 2 }));
      return { season: y, players };
    } catch (e) {
      log(`lists: ${key} not available (${e.message})`);
    }
  }
  return null;
}

const keep = (name, value) => value ?? prev[name] ?? null;
const protour = keep('protour', await list('1YEAR', false));
const pc = keep('pc', await list('PC'));
const et = keep('et', await list('ET'));
const women = keep('women', await list('Women'));

// Season listings: the tournaments feed ignores the type filter, so filter here.
async function season(y) {
  try {
    return (await getAll(TOURNAMENTS, { seasonID: String(y) }, 200)).map(t => ({ id: String(t.id), ...t.attributes }));
  } catch (e) {
    log(`lists: season ${y} listing failed (${e.message})`);
    return null;
  }
}
const seasons = {};
for (const y of [year - 1, year, year + 1]) seasons[y] = await season(y);

// Women's Series results for the Women's list season (winners named from the list).
let womenEvents = prev.womenEvents ?? [];
const wSeason = women?.season ?? year;
if (seasons[wSeason]) {
  const names = new Map((women?.players ?? []).map(p => [p.id, { name: p.name, country: p.country }]));
  womenEvents = seasons[wSeason]
    .filter(t => String(t.tournamentTypeID) === '84' || /women'?s world matchplay/i.test(t.name))
    .map(t => {
      const w = t.winnerParticipantID ? String(t.winnerParticipantID) : null;
      return {
        id: t.id,
        name: t.name.replace(/^\d{4}\s+/, ''),
        date: t.startDate,
        matchplay: !/series/i.test(t.name),
        winner: w ? { id: w, ...(names.get(w) ?? { name: null, country: null }) } : null,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Q-School: the newest season whose events have started, else the last one.
let qschool = prev.qschool ?? null;
const qEvents = y => (seasons[y] ?? []).filter(t => ['85', '87'].includes(String(t.tournamentTypeID)));
for (const y of [year + 1, year, year - 1]) {
  const evs = qEvents(y);
  if (!evs.length) continue;
  const started = evs.some(t => t.startDate <= today());
  if (!started && y !== year - 1 && qEvents(y - 1).length) {
    qschool = { ...(qschool ?? {}), next: { season: y, start: evs.map(t => t.startDate).sort()[0] } };
    continue;
  }
  const details = [];
  for (const t of evs) {
    try {
      details.push(normaliseTournament(await get(`${TOURNAMENTS}${t.id}`)));
    } catch (e) {
      log(`lists: Q-School ${t.id} failed (${e.message})`);
    }
  }
  if (details.length) qschool = { ...qschoolSummary(y, details), next: qschool?.next?.season > y ? qschool.next : null };
  break;
}

const changed = await writeJsonIfChanged(OUT, { updatedAt: new Date().toISOString(), protour, pc, et, women, womenEvents, qschool }, { stamp: 'updatedAt' });
log(
  `lists: ProTour ${protour?.players.length ?? 0}, PC ${pc?.players.length ?? 0}, ET ${et?.players.length ?? 0}, Women ${women?.players.length ?? 0}, Q-School ${qschool?.season ?? 'none'} (${changed ? 'updated' : 'unchanged'})`,
);
