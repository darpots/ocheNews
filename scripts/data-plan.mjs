// Decides what the hourly data job refreshes this hour (no network, no installs),
// so quiet days don't rebuild the site every hour:
//   - calendar:     three times a day (06, 12 and 18 UK)
//   - tournament:   the same three times, and every hour on an event day
//                   (order of play, results and the draw on built pages)
//   - live race:    every hour while a ranking event is being played or is
//                   waiting to enter the official list; otherwise dormant (the
//                   three daily slots still look for a new event starting)
//   - new day:      the first run after midnight UK writes src/data/site-day.json,
//                   so the site rebuilds even on a quiet day: pages built with the
//                   UK date ("Today", "in 3 days", an event's day) never go stale
// The Order of Merit, form (Elo) and player profiles refresh once a day in the
// players job. A run started with full=true refreshes everything (cron-job.org's
// hourly dispatches don't set it, so they follow the plan).
// Prints `key=true|false` lines for $GITHUB_OUTPUT.
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const read = f => {
  try {
    return JSON.parse(readFileSync(ROOT + f, 'utf8'));
  } catch {
    return null;
  }
};
const now = new Date(process.env.PLAN_NOW || Date.now());
const parts = Object.fromEntries(
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now)
    .map(p => [p.type, p.value]),
);
const today = `${parts.year}-${parts.month}-${parts.day}`;
const hour = Number(parts.hour);

/** @param {{ today: string, hour: number, manual?: boolean, calendar?: any, tournament?: any, liveRace?: any, siteDay?: { day: string } | null }} o */
export function plan({ today, hour, manual, calendar, tournament, liveRace, siteDay }) {
  const slot = manual || [6, 12, 18].includes(hour);
  const on = e => !!e && e.start <= today && e.end >= today;
  const eventDay = (calendar?.events || []).some(on) || on(tournament?.tournament);
  const racing = (liveRace?.pending || []).length > 0;
  const newDay = siteDay?.day !== today;
  return { calendar: slot, tournament: slot || eventDay, liveRace: slot || eventDay || racing, newDay, eventDay, racing };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const p = plan({
    today,
    hour,
    manual: process.env.FULL === 'true',
    calendar: read('src/data/calendar.json'),
    tournament: read('src/data/tournament.json'),
    liveRace: read('src/data/live-race.json'),
    siteDay: read('src/data/site-day.json'),
  });
  console.error(`UK ${today} ${hour}:00 · event day: ${p.eventDay} · live race pending: ${p.racing}`);
  const any = p.calendar || p.tournament || p.liveRace || p.newDay;
  console.log(
    [`calendar=${p.calendar}`, `tournament=${p.tournament}`, `liverace=${p.liveRace}`, `newday=${p.newDay}`, `today=${today}`, `any=${any}`].join('\n'),
  );
}
