// The TV events that take their fields from a ranking list on a cut-off date,
// and where each one's qualification race stands. Used by /races, the calendar
// cards and the event pages. Rules: PDC Tour rules, section 3.1.
import lists from '../data/lists.json';
import { ukDate } from './html.mjs';

type ListKey = 'et' | 'pc';
type RaceDef = { key: string; re: RegExp; rule: string; list?: ListKey };

export const RACE_DEFS: RaceDef[] = [
  { key: 'masters', re: /world masters/i, rule: 'Top 24 on the Order of Merit' },
  { key: 'matchplay', re: /^world matchplay$/i, rule: "World's top 16, then the next 16 on the ProTour list" },
  { key: 'grand-prix', re: /^world grand prix$/i, rule: "World's top 16, then the next 16 on the ProTour list" },
  { key: 'european-championship', re: /^european championship$/i, rule: 'Top 32 on the European Tour list', list: 'et' },
  { key: 'players-championship-finals', re: /^players championship finals$/i, rule: 'Top 64 on the Players Championship list', list: 'pc' },
];

export type RaceStatus = { key: string; rule: string; live: boolean; startsOn: string | null; days: number | null };

const L = lists as any;
const daysBetween = (a: string, b: string) => Math.ceil((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * The qualification race for an event, or null when the event isn't picked from a
 * list or has already started. Rolling lists (World, ProTour) are always live; a
 * season list is live once it is the event's own season, before that it opens with
 * the season's first event.
 */
export function raceFor(ev: { name: string; start: string }, today = ukDate()): RaceStatus | null {
  const def = RACE_DEFS.find(d => d.re.test(ev.name));
  if (!def || ev.start <= today) return null;
  if (!def.list) return { key: def.key, rule: def.rule, live: true, startsOn: null, days: null };
  const year = ev.start.slice(0, 4);
  const startsOn: string | null = L.seasonStarts?.[year]?.[def.list] ?? null;
  const live = String(L[def.list]?.season) === year || (!!startsOn && startsOn <= today);
  return { key: def.key, rule: def.rule, live, startsOn: live ? null : startsOn, days: !live && startsOn ? daysBetween(today, startsOn) : null };
}
