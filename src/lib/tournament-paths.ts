import data from '../data/tournament.json';
import calendar from '../data/calendar.json';

export function tournamentPaths() {
  const events = new Map<string, typeof data.tournament | (typeof calendar.events)[number]>();
  for (const ev of [data.tournament, ...calendar.events]) {
    if (ev && !events.has(String(ev.id))) events.set(String(ev.id), ev);
  }
  return [...events].map(([id, ev]) => ({ params: { id }, props: { ev } }));
}
