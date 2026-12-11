// TV sync: hold live updates back by a viewer-chosen delay so scores, leg
// flashes and 180s land when they happen on the viewer's TV (PDC's live data
// usually runs ahead of the broadcast: a few seconds on satellite, much more on
// streaming apps).
//
// Every live value the site reads goes through here: record(key, value) keeps a
// short history, at(key) returns the value as it was `delay` ago. With no
// history that old yet, nothing is returned: the newest value
// we have is ahead of the viewer's TV, so showing it would spoil the score.
// The delay is per device (localStorage), and the history stays in this tab.

const KEY = 'oche-tv-delay';
const HISTORY_KEY = 'oche-tv-history';
const HISTORY_LIMIT = 500_000;
const hist = new Map(); // key -> [{ t, v, s }] oldest first (s = JSON, to skip repeats)
const listeners = new Set();
let delayMs = 0,
  ticker = 0,
  lastLegAt = 0;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let saveTimer;

try {
  delayMs = Math.max(0, Math.min(180_000, Number(localStorage.getItem(KEY)) || 0));
} catch {
  /* private mode */
}

function prune(list, now) {
  // Keep what the delay needs, plus an older entry to fall back on. Keep two
  // minutes even with sync off, so a viewer can turn it on without waiting.
  const keep = now - Math.max(delayMs, 120_000) - 15_000;
  while (list.length > 2 && list[1].t < keep) list.shift();
}

try {
  const now = Date.now();
  for (const [key, list] of JSON.parse(sessionStorage.getItem(HISTORY_KEY) || '[]')) {
    const entries = list.map(([t, v]) => ({ t, v, s: JSON.stringify(v) }));
    prune(entries, now);
    if (entries.length) hist.set(key, entries);
  }
} catch {
  /* unavailable or unreadable storage */
}

function saveHistory() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    const now = Date.now();
    const recent = [...hist].sort(([, a], [, b]) => b.at(-1).t - a.at(-1).t);
    const saved = [];
    let size = 2;
    for (const [key, list] of recent) {
      prune(list, now);
      const entry = JSON.stringify([key, list.map(({ t, v }) => [t, v])]);
      if (size + entry.length + 1 > HISTORY_LIMIT) continue;
      saved.push(entry);
      size += entry.length + 1;
    }
    sessionStorage.setItem(HISTORY_KEY, `[${saved.join(',')}]`);
  } catch {
    /* keep using in-memory history if storage is unavailable */
  }
}

if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => {
    if (saveTimer !== undefined) saveHistory();
  });

/** Current delay in ms (0 = off). */
export const getDelay = () => delayMs;

/** Set the delay (ms; 0 turns it off), remember it on this device, and tell the pages. */
export function setDelay(ms) {
  delayMs = Math.max(0, Math.min(180_000, Math.round(ms / 1000) * 1000));
  try {
    if (delayMs) localStorage.setItem(KEY, String(delayMs));
    else localStorage.removeItem(KEY);
  } catch {
    /* fine */
  }
  tick();
  listeners.forEach(cb => {
    try {
      cb(delayMs);
    } catch {
      /* page gone */
    }
  });
}

/** Called when the delay changes, and every second while it's on (so delayed values come due). */
export function onDelayTick(cb) {
  listeners.add(cb);
  tick();
  return () => listeners.delete(cb);
}

function tick() {
  clearInterval(ticker);
  if (delayMs && typeof window !== 'undefined')
    ticker = window.setInterval(
      () =>
        listeners.forEach(cb => {
          try {
            cb(delayMs);
          } catch {
            /* fine */
          }
        }),
      1000,
    );
}

/** Keep a live value (only when it changed). Returns the value as it should be shown now. */
export function record(key, v) {
  if (v === undefined) return at(key);
  const now = Date.now();
  const list = hist.get(key) || [];
  const s = JSON.stringify(v);
  if (!list.length || list[list.length - 1].s !== s) {
    // A leg (or set) won in a live match: remembered for 'Sync to my TV'.
    const prev = list[list.length - 1]?.v;
    if (key.startsWith('m:') && prev && v && (String(prev.legs) !== String(v.legs) || String(prev.sets) !== String(v.sets))) lastLegAt = now;
    list.push({ t: now, v, s });
    // Batch a burst of match and leg updates into one storage write.
    if (typeof window !== 'undefined') saveTimer ??= setTimeout(saveHistory, 250);
  }
  prune(list, now);
  hist.set(key, list);
  return at(key);
}

/**
 * The value as it was `delay` ago. Undefined while there's no history that old
 * (the page opened, or the delay was raised, less than `delay` ago): every value
 * we hold then is ahead of the viewer's TV, so callers show nothing live yet.
 */
export function at(key) {
  const list = hist.get(key);
  if (!list?.length) return undefined;
  if (!delayMs) return list[list.length - 1].v;
  const due = Date.now() - delayMs;
  let pick;
  for (const e of list) {
    if (e.t <= due) pick = e;
    else break;
  }
  return pick?.v;
}

/** Ms until delayed values start to show for this key (0 when they already do, or the delay is off). */
export function holdingFor(key) {
  const list = hist.get(key);
  if (!delayMs || !list?.length) return 0;
  return Math.max(0, list[0].t + delayMs - Date.now());
}

/** Countdown for a score that still needs history before it can be shown. */
export function holdingLabel(key) {
  const seconds = key ? Math.ceil(holdingFor(key) / 1000) : 0;
  return seconds ? `TV sync: live scores in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
}

/** "Now" as the viewer sees it (for time-based checks such as breaks). */
export const shownNow = () => Date.now() - delayMs;

/**
 * Sync to the viewer's TV: they tap the moment a leg is won on screen; the delay
 * becomes the time since that leg's result reached us. (Legs are a minute or
 * more apart, so the match-up is clear even on a stream a minute behind.)
 * Returns the new delay in ms, or null if no leg has been won since the page opened.
 */
export function syncToTv() {
  if (!lastLegAt || Date.now() - lastLegAt > 180_000) return null;
  setDelay(Date.now() - lastLegAt);
  return delayMs;
}

/** Whether a leg has been won recently enough to sync against. */
export const canSync = () => !!lastLegAt && Date.now() - lastLegAt <= 180_000;
