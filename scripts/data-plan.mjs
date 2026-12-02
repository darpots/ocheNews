// Decides what the hourly data job refreshes this hour (no network, no installs),
// so quiet days don't rebuild the site every hour:
//   - calendar:     three times a day (06, 12 and 18 UK)
//   - tournament:   the same three times, and every hour on an event day
//                   (order of play, results and the draw on built pages)
//   - live race:    every hour while a ranking event is being played or is
//                   waiting to enter the official list; otherwise dormant (the
//                   three daily slots still look for a new event starting)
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

export function plan({ today, hour, manual, calendar, tournament, liveRace }) {
  const slot = manual || [6, 12, 18].includes(hour);
  const on = e => !!e && e.start <= today && e.end >= today;
  const eventDay = (calendar?.events || []).some(on) || on(tournament?.tournament);
  const racing = (liveRace?.pending || []).length > 0;
  return { calendar: slot, tournament: slot || eventDay, liveRace: slot || eventDay || racing, eventDay, racing };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const p = plan({
    today,
    hour,
    manual: process.env.FULL === 'true',
    calendar: read('src/data/calendar.json'),
    tournament: read('src/data/tournament.json'),
    liveRace: read('src/data/live-race.json'),
  });
  console.error(`UK ${today} ${hour}:00 · event day: ${p.eventDay} · live race pending: ${p.racing}`);
  const any = p.calendar || p.tournament || p.liveRace;
  console.log([`calendar=${p.calendar}`, `tournament=${p.tournament}`, `liverace=${p.liveRace}`, `any=${any}`].join('\n'));
}
