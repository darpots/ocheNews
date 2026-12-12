// Which newsdesk edition is due now (UK time), for the scheduled routine (NEWSDESK.md, section 0).
// Prints one word: morning (05), midday, evening (19) or none.
// The midday edition carries the day's preview, so on a day when play starts before 1:30pm
// it goes out at 11am; otherwise at 1pm. The routine fires at 11 and 13 (both GMT and BST).
// Usage: node scripts/news/edition.mjs [--now=ISO]
import { readFileSync } from 'node:fs';

/** @param {{ hour: number, firstStart: string | null }} o  firstStart: today's first match time (HH:MM, UK) or null */
export function edition({ hour, firstStart }) {
  if (hour === 5) return 'morning';
  if (hour === 19) return 'evening';
  const early = !!firstStart && firstStart < '13:30';
  if (hour === (early ? 11 : 13)) return 'midday';
  return 'none';
}

/** Today's first match time (HH:MM) in the current tournament, or null. */
export function firstStart(tournament, day) {
  const times = (tournament?.stages || [])
    .flatMap(s => s.fixtures || [])
    .filter(f => f.date === day && f.time)
    .map(f => String(f.time).slice(0, 5))
    .sort();
  return times[0] || null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = process.argv.find(a => a.startsWith('--now='));
  const now = new Date(arg ? arg.slice(6) : Date.now());
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map(x => [x.type, x.value]),
  );
  const day = `${p.year}-${p.month}-${p.day}`;
  const t = JSON.parse(readFileSync(new URL('../../src/data/tournament.json', import.meta.url), 'utf8')).tournament;
  console.log(edition({ hour: Number(p.hour), firstStart: firstStart(t, day) }));
}
