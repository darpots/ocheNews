const d = s => new Date(s + 'T12:00:00Z');
const fmt = (s, o) => d(s).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });

export const dayNum = s => fmt(s, { day: 'numeric' });
export const monthShort = s => fmt(s, { month: 'short' });
export const monthLong = s => fmt(s, { month: 'long', year: 'numeric' });
export const weekday = s => fmt(s, { weekday: 'short' });
export const longDate = s => fmt(s, { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = s => fmt(s, { day: 'numeric', month: 'short' });

export function dateRange(start, end) {
  if (!end || start === end) return fmt(start, { day: 'numeric', month: 'short', year: 'numeric' });
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  if (sameMonth) return `${dayNum(start)}–${fmt(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  return `${fmt(start, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })} – ${fmt(end, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

/** A score as HTML ("1–0"): the dash in the body font, spaced, so a condensed 1-0 never reads as 10. */
export const scoreHtml = (a, b) => `${a ?? 0}<i class="sdash">–</i>${b ?? 0}`;

export const money = n => '£' + Math.round(n).toLocaleString('en-GB');

function relativeDays(iso, now = new Date()) {
  const days = Math.round((Date.parse(iso) - now.getTime()) / 864e5);
  if (days === 0) return 'Today';
  if (days === -1) return 'Yesterday';
  if (days > -7 && days < 0) return `${-days} days ago`;
  return null;
}

export function newsDate(iso) {
  const rel = relativeDays(iso.slice(0, 10) + 'T12:00:00Z');
  return rel || new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Stable pastel gradient for initials avatars. */
export function avatarColours(name = '') {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return [`hsl(${h} 45% 38%)`, `hsl(${(h + 40) % 360} 55% 55%)`];
}
export const initials = name =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** The UTC offset in effect in the UK, for converting local start times. */
export function ukZone(date) {
  const d = date ? new Date(`${date}T12:00:00Z`) : new Date();
  const n =
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', timeZoneName: 'short' }).formatToParts(d).find(p => p.type === 'timeZoneName')?.value || '';
  return n === 'GMT' || n === 'BST' ? n : /\+1/.test(n) ? 'BST' : 'GMT';
}

/** A UK start time ("20:15") on the 12-hour clock: "8:15pm". */
export function ukClock(hhmm, showMinutes = false) {
  if (!hhmm) return null;
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(h)) return null;
  return `${h % 12 || 12}${m || showMinutes ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}

/** A displayed start time, with the UK label. */
export const ukTime = (hhmm, _date) => (ukClock(hhmm) ? `${ukClock(hhmm)} UK` : null);

const londonTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const londonDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' });

export const ukHHMM = (at = Date.now()) => londonTime.format(at);
export const snapshotTime = at => {
  const date = new Date(at);
  return `${londonDay.format(date)}, ${ukClock(ukHHMM(date.getTime()), true)}`;
};

export function updateAge(at, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  return minutes === 0 ? 'just now' : `${minutes} min ago`;
}
