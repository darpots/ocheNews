// Browser-side live scores, shared by the live bar and the page underneath.
//
// Two ways in:
//  - push: once a match is in play, the page subscribes to PDC's live-scoring
//    database (Firestore) and gets every change as it happens; the Firebase
//    client is only downloaded at that point.
//  - poll: a batch fetch every few seconds, used until push is running and as a
//    fallback if it ever drops (blocked network, old browser).
// Pages keep their own timers; while push is running they only need a slow
// safety check, and watchLive() calls them back the moment a score changes.
import { afterPaint, fetchLive, pollLive } from './live-poll.mjs';
import { record, at as delayed, onDelayTick, shownNow, getDelay, holdingFor } from './tv-delay.mjs';
import {
  liveMatches,
  liveLeg,
  liveLegs,
  slimLiveData,
  legFromTurns,
  legSummary,
  legResult,
  liveCurrentLeg,
  checkoutAt,
  matchAtTime,
  LIVE_KEY,
  LIVE_PROJECT,
} from './pdc.mjs';

/** How often the live score is polled when push isn't running (ms). */
export const LIVE_TICK = 8_000;
/** Safety check while push is running (ms). */
export const PUSH_TICK = 30_000;

const tournaments = new Map();
const fixtures = new Map();

/** Share the tournament response and any pending request across page scripts. */
export function fetchTournament(id) {
  const key = String(id);
  const cached = tournaments.get(key);
  if (cached && Date.now() < cached.expires) return cached.promise;
  const promise = fetchLive(`https://tournaments.darts.web.gc.pdcservices.co.uk/v2/${key}`, { cache: 'no-store' })
    .then(async response => {
      if (!response.ok) throw new Error(`tournament ${response.status}`);
      const data = await response.json();
      entry.expires = Date.now() + 28_000;
      return data;
    })
    .catch(error => {
      tournaments.delete(key);
      throw error;
    });
  const entry = { expires: Infinity, promise };
  tournaments.set(key, entry);
  return promise;
}

// Recovery should revalidate successful responses while still sharing pending requests.
if (typeof window !== 'undefined') {
  const invalidate = () => {
    if (document.hidden) return;
    for (const [key, entry] of tournaments) if (Number.isFinite(entry.expires)) tournaments.delete(key);
    for (const [key, entry] of fixtures) if (Number.isFinite(entry.at)) fixtures.delete(key);
  };
  window.addEventListener('online', invalidate);
  document.addEventListener('visibilitychange', invalidate);
}

const pushed = new Map(); // fixture id -> slim live match, kept current by the listeners
const pushedLeg = new Map(); // fixture id -> { set, leg, data: legFromTurns(...), prevFirst }
const watching = new Map(); // `${tid}:${id}` -> unsubscribe
const callbacks = new Set();
const legKeyFor = (id, set, leg) => `pl:${id}:${set}:${leg}`;
let dbPromise = null,
  pushOk = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let notifyTimer;

// Everything live comes over one connection (the Firestore client multiplexes every
// listener on it). It can stall without an error (a phone's connection, two boards
// streaming at once), but it is also quiet for minutes in a break, so quiet alone
// proves nothing. A match in play that has been quiet for QUIET_MS is checked with one
// small request: if PDC has moved on and push hasn't, the match is 'behind' (pages fetch
// it directly) and the connection is restarted. Quiet and up to date: push stays trusted.
const lastPush = new Map(); // fixture id -> ms, last pushed update of the match or its leg
const QUIET_MS = 15_000;
// The leg in play has its own listener; it can go quiet while the match document keeps
// arriving (each visit changes both), which says it has stalled.
const lastLegPush = new Map(); // fixture id -> ms
const legFresh = id => Date.now() - (lastLegPush.get(String(id)) || 0) < 20_000;
const behind = new Set(); // fixture ids push is known to be behind on
const stalled = () => behind.size > 0;
const sigOf = m => (m ? JSON.stringify([m.status, m.set, m.leg, m.legs, m.sets, m.stats?.map(x => x?.avg ?? null)]) : '');
let restartAt = 0;
async function check(tid, id) {
  const now = (await liveMatches(tid, [id])).get(id);
  if (!now) return;
  let late = sigOf(now) !== sigOf(pushed.get(id));
  const pl = pushedLeg.get(id);
  if (!late && now.status === 'live' && now.leg && pl?.ready && pl.leg === now.leg && pl.set === (now.set || 1)) {
    const l = await liveLeg(tid, id, now.set || 1, now.leg);
    if (l && (l.visits.length !== pl.data.visits.length || l.dartsIn !== pl.data.dartsIn)) late = true;
  }
  if (!late) {
    if (behind.delete(id)) notify();
    return;
  }
  behind.add(id);
  notify(); // pages fetch it directly now
  // Restart the connection (every listener resumes from the server), at most every 30s.
  if (Date.now() - restartAt > 30_000) {
    restartAt = Date.now();
    try {
      const { fs, db: store } = await db();
      await fs.disableNetwork(store);
      await fs.enableNetwork(store);
    } catch {
      /* next check tries again */
    }
  }
}
/** @type {ReturnType<typeof pollLive> | undefined} */
let watchdog;
function startWatchdog() {
  watchdog ??= pollLive(
    async resumed => {
      const checks = [];
      for (const key of watching.keys()) {
        const [tid, id] = key.split(':');
        if (pushed.get(id)?.status !== 'live') {
          behind.delete(id);
          continue;
        }
        const quiet = Date.now() - (lastPush.get(id) || 0) > QUIET_MS;
        if (resumed || quiet || behind.has(id)) checks.push(check(tid, id));
      }
      const results = await Promise.allSettled(checks);
      return results.every(result => result.status === 'fulfilled');
    },
    () => QUIET_MS,
  );
}

/** True while push updates are flowing for every match being watched (pages then poll only as a slow safety check). */
export const isPushing = () => pushOk && watching.size > 0 && !stalled();

/** Live documents for these fixtures; served from push data when every one is watched, else one shared request per tick. */
export async function liveFor(tournamentId, ids) {
  // Keep the undelayed document for leg lookups while pages see the TV-delayed score.
  const { matches, failed } = await liveForRaw(tournamentId, ids);
  const out = new Map();
  for (const [id, match] of matches) {
    rawLive.set(id, match);
    const shown = record(`m:${id}`, match);
    if (shown !== undefined) out.set(id, shown);
  }
  if (failed) failedBatches.add(out);
  return out;
}
const rawLive = new Map(); // fixture id -> latest live document (undelayed)
/** A match can start before the schedule and delayed score both say it is in play. */
export const isLiveNow = id => rawLive.get(String(id))?.status === 'live';
// Track failure on the returned batch, even when concurrent callers mix cache hits and misses.
const failedBatches = new WeakSet();
export const liveDown = batch => failedBatches.has(batch);

async function liveForRaw(tournamentId, ids) {
  const list = [...new Set(ids.map(String))];
  const pushing = isPushing();
  const out = new Map();
  const pending = new Map();
  const missing = [];
  const now = Date.now();
  for (const [key, entry] of fixtures) {
    if (now - entry.at >= PUSH_TICK * 2) fixtures.delete(key);
  }
  for (const id of list) {
    if (pushing && watching.has(`${tournamentId}:${id}`) && pushed.has(id) && !behind.has(id)) {
      out.set(id, pushed.get(id));
      continue;
    }
    const key = `${tournamentId}:${id}`;
    const entry = fixtures.get(key);
    const ttl = pushing && pushed.get(id)?.status !== 'live' ? PUSH_TICK : LIVE_TICK - 1_000;
    if (entry && now - entry.at < ttl) pending.set(id, entry.promise);
    else missing.push(id);
  }
  if (missing.length && !(typeof document !== 'undefined' && document.hidden)) {
    const batch = liveMatches(tournamentId, missing);
    for (const id of missing) {
      const key = `${tournamentId}:${id}`;
      const entry = {
        at: Infinity,
        promise: batch.then(
          matches => {
            entry.at = Date.now();
            return matches.get(id);
          },
          error => {
            fixtures.delete(key);
            throw error;
          },
        ),
      };
      fixtures.set(key, entry);
      pending.set(id, entry.promise);
    }
  }
  const results = await Promise.allSettled(pending.values());
  let index = 0;
  for (const id of pending.keys()) {
    const result = results[index++];
    if (result.status === 'fulfilled' && result.value) out.set(id, result.value);
  }
  return { matches: out, failed: results.some(result => result.status === 'rejected') };
}

function db() {
  dbPromise ||= Promise.all([import('firebase/app'), import('firebase/firestore')]).then(([app, fs]) => {
    const a = app.getApps().find(x => x.name === 'oche-live') || app.initializeApp({ apiKey: LIVE_KEY, projectId: LIVE_PROJECT }, 'oche-live');
    return { fs, db: fs.getFirestore(a) };
  });
  return dbPromise;
}

const notify = () => {
  clearTimeout(notifyTimer);
  // Batch bursts (score, stats and leg all change together) into one redraw.
  notifyTimer = setTimeout(
    () =>
      callbacks.forEach(cb => {
        try {
          cb();
        } catch {
          /* page gone */
        }
      }),
    120,
  );
};

/**
 * Subscribe to these fixtures (call it on every refresh; it only adds what's
 * new) and register `onChange`, called after each pushed change. Also follows
 * the leg in play, so every visit arrives as it's thrown.
 */
export async function watchLive(tournamentId, ids, onChange) {
  if (document.hidden || !navigator.onLine) return isPushing();
  if (onChange) callbacks.add(onChange);
  const want = [...new Set(ids.map(String))].filter(id => isLiveNow(id) && !watching.has(`${tournamentId}:${id}`));
  if (!want.length) return isPushing();
  try {
    await afterPaint();
    if (document.hidden || !navigator.onLine || (onChange && !callbacks.has(onChange))) return isPushing();
    if (!want.some(isLiveNow)) return isPushing();
    const { fs, db: store } = await db();
    if (document.hidden || !navigator.onLine || (onChange && !callbacks.has(onChange))) return isPushing();
    for (const id of want) {
      const key = `${tournamentId}:${id}`;
      if (watching.has(key) || !isLiveNow(id)) continue;
      let legOff = null,
        legKey = '';
      lastPush.set(id, Date.now()); // listening from now: give it time to deliver
      const off = fs.onSnapshot(
        fs.doc(store, `tournaments/${tournamentId}/matches/${id}`),
        snap => {
          pushOk = true;
          lastPush.set(id, Date.now());
          if (!snap.metadata.fromCache && behind.delete(id)) notify(); // fresh from the server again
          const m = slimLiveData(id, snap.data());
          if (m) pushed.set(id, m);
          // Follow the current leg's visits too (each one changes the score left).
          const lk = m && m.status === 'live' && m.leg ? `${m.set || 1}/${m.leg}` : '';
          // The match moved on (a visit changed the stats) but the leg listener has said nothing
          // for a while: it has stalled, so listen to the leg again from scratch.
          if (lk && lk === legKey && !legFresh(id)) {
            legOff?.();
            legOff = null;
            legKey = '';
          }
          if (lk !== legKey) {
            legOff?.();
            legOff = null;
            legKey = lk;
            // Who threw first in the leg just finished: they don't throw first in the next one.
            const before = pushedLeg.get(id);
            const prevFirst = before?.data.visits[0] ? (before.data.visits[0].isParticipant1 ? 0 : 1) : (before?.prevFirst ?? null);
            const prevLastAt = before?.data.lastAt ?? before?.prevLastAt ?? null;
            const prevResult = before ? legResult(before.data) : null;
            if (lk && m) {
              const set = m.set || 1,
                leg = m.leg;
              const follows = before && before.leg === leg - 1;
              const same = before && before.leg === leg && before.set === set; // listening again to the same leg
              pushedLeg.set(
                id,
                same
                  ? { ...before, ready: before.ready }
                  : {
                      set,
                      leg,
                      data: legFromTurns([], set, leg),
                      prevFirst: follows ? prevFirst : null,
                      prevLastAt: follows ? prevLastAt : null,
                      prevResult: follows ? prevResult : null,
                      ready: false,
                    },
              );
              lastLegPush.set(id, Date.now());
              legOff = fs.onSnapshot(
                fs.collection(store, `tournaments/${tournamentId}/matches/${id}/sets/${set}/legs/${leg}/turns`),
                q => {
                  lastPush.set(id, Date.now());
                  lastLegPush.set(id, Date.now());
                  const cur = pushedLeg.get(id);
                  const data = legFromTurns(
                    q.docs.map(d => d.data()),
                    set,
                    leg,
                  );
                  pushedLeg.set(id, { ...cur, data, ready: true });
                  record(legKeyFor(id, set, leg), data);
                  notify();
                },
                () => {},
              );
            }
          }
          notify();
        },
        () => {
          pushOk = false;
          watching.get(key)?.();
          watching.delete(key);
        },
      );
      watching.set(key, () => {
        off();
        legOff?.();
      });
    }
  } catch {
    dbPromise = null;
    pushOk = false;
  }
  if (watching.size) startWatchdog();
  return isPushing();
}

/**
 * The leg in play for a live match: from pushed data when it's flowing (no
 * extra request, and every dart shows), else one fetch.
 */
export async function currentLeg(tournamentId, shown) {
  if (!shown) return null;
  // Work out the leg from the latest data, then hand back what the TV delay says is due.
  const raw = rawLive.get(String(shown.id)) || shown;
  const now = await currentLegRaw(tournamentId, raw).catch(() => null);
  const v = record(`leg:${shown.id}`, now ?? null);
  return shown.status === 'live' ? v : null;
}

const syncLegCache = new Map(); // fixture id -> finished legs and past sets
const syncLegReads = new Map(); // current leg requests shared by redraws

function syncPushedLeg(id, set, leg) {
  const p = pushedLeg.get(String(id));
  return isPushing() && !behind.has(String(id)) && p?.ready && p.set === set && p.leg === leg ? p.data : null;
}

function readSyncLeg(tid, id, set, leg) {
  const pushed = syncPushedLeg(id, set, leg);
  if (pushed) return Promise.resolve(pushed);
  const key = legKeyFor(id, set, leg);
  const now = Date.now();
  const cached = syncLegReads.get(key);
  if (cached && now - cached.at < 3_000) return cached.promise;
  for (const [k, v] of syncLegReads) if (now - v.at >= 3_000) syncLegReads.delete(k);
  const promise = liveLeg(tid, id, set, leg);
  syncLegReads.set(key, { at: now, promise });
  return promise;
}

/** The same delayed match and legs for the home tile and the match centre. Call after liveFor(). */
export async function syncedMatch(tid, id) {
  const raw = rawLive.get(String(id));
  if (!getDelay() || !raw || raw.status === 'upcoming') return null;
  const key = `m:${id}`;
  const legKey = legKeyFor(id, raw.set || 1, raw.leg);
  const due = shownNow();
  const match = delayed(key, due);
  const current = raw.leg ? await readSyncLeg(tid, id, raw.set || 1, raw.leg).catch(() => null) : null;
  const ended = raw.status === 'result' && current ? checkoutAt(current) : 0;
  if (current && !syncPushedLeg(id, raw.set || 1, raw.leg)) {
    // A REST read can finish after a newer push snapshot has already been recorded.
    record(legKey, current);
  }
  if (ended && ended <= due) return { match: raw, legs: null, holdKey: null };
  if (!ended && raw.status === 'result' && match?.status === 'result') return { match, legs: null, holdKey: null };
  if (!syncLegCache.has(id)) syncLegCache.set(id, new Map());
  const legs = await liveLegs(tid, id, raw, syncLegCache.get(id), readSyncLeg).catch(() => []);
  const timed = matchAtTime(raw, legs, due, match, (set, leg) => delayed(legKeyFor(id, set, leg), due));
  if (timed) return { ...timed, holdKey: null };

  // An untimed turn can only be shown from a snapshot. Earlier legs were
  // already finished when the recorded match moved beyond them.
  const prior = match?.status === 'live' && legs.filter(l => l.setNumber < (match.set || 1) || (l.setNumber === (match.set || 1) && l.legNumber < match.leg));
  const shownKey = match?.status === 'live' ? legKeyFor(id, match.set || 1, match.leg) : legKey;
  const shownLeg = delayed(shownKey, due);
  const shown = prior || [];
  if (match?.status === 'live' && shownLeg) {
    // The scorer can write the winning dart before the recorded score includes it.
    if (!legResult(shownLeg) || match.legs[0] + match.legs[1] >= match.leg) shown.push(shownLeg);
  }
  const holdKey = [key, shownKey].find(k => holdingFor(k) > 0) || null;
  return { match, legs: shown, holdKey };
}

const legMemo = new Map(); // fixture id -> { at, key, p } (one fetch every few seconds when push isn't running)

async function currentLegRaw(tournamentId, m) {
  if (!m || m.status !== 'live' || !m.leg) return null;
  const p = pushedLeg.get(String(m.id));
  if (isPushing() && !behind.has(String(m.id)) && p?.ready && p.leg === m.leg && p.set === (m.set || 1)) {
    // A new leg with no darts yet and no memory of the last one: ask once.
    if (!p.data.visits.length && !p.data.dartsIn && (p.prevFirst == null || p.prevLastAt == null) && m.leg > 1) return liveCurrentLeg(tournamentId, m);
    return legSummary(p.data, m, p.prevFirst, p.prevLastAt, p.prevResult);
  }
  const key = `${m.set}/${m.leg}`,
    c = legMemo.get(String(m.id));
  if (c && c.key === key && Date.now() - c.at < 3_000) return c.p;
  const p2 = liveCurrentLeg(tournamentId, m);
  legMemo.set(String(m.id), { at: Date.now(), key, p: p2 });
  return p2;
}

/** The pushed leg in play (as legFromTurns returns it), if push has it for this set and leg. */
export function pushedLegFor(id, set, leg) {
  if (!isPushing() || behind.has(String(id))) return null;
  if (getDelay()) return delayed(legKeyFor(id, set, leg)) ?? null;
  const p = pushedLeg.get(String(id));
  return p?.ready && p.set === set && p.leg === leg ? p.data : null;
}

// While a TV delay is on, delayed values come due without any new data: redraw every second.
onDelayTick(() => notify());

/** Remove a page's callback (on navigation). */
export function unwatch(onChange) {
  callbacks.delete(onChange);
  if (callbacks.size) return;
  for (const stop of watching.values()) stop();
  watching.clear();
  behind.clear();
  pushOk = false;
  watchdog?.stop();
  watchdog = undefined;
}
