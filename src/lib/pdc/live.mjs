import { fetchLive } from '../live-poll.mjs';
// PDC's live layer (Firestore): scores, legs and visits as they happen.
import { shownNow } from '../tv-delay.mjs';

// ---------------------------------------------------------------------------
// Live layer: PDC's own Firestore, which pdc.tv reads from every visitor's
// browser with its public web key. Scores update as each leg is won and the
// stats (average, 180s, checkout %) as each visit lands, while the official
// feeds above only fill in after the match (stats often the next day). The
// official figures always win when both exist. If this ever stops answering,
// callers fall back to the official feeds alone.
// ---------------------------------------------------------------------------
export const LIVE_PROJECT = 'professional-darts-corporation';
const LIVE_DB = `projects/${LIVE_PROJECT}/databases/(default)/documents`;
const LIVE_URL = `https://firestore.googleapis.com/v1/${LIVE_DB}`;
export const LIVE_KEY = 'AIzaSyCjME19V2rot9OJqrt96Yigqcx3B0nYMgI';
const LIVE_FIELDS = ['status', 'legScore', 'setScore', 'stats', 'currentLeg', 'currentSet'];

const fsVal = v =>
  v == null
    ? null
    : 'timestampValue' in v
      ? v.timestampValue
      : 'integerValue' in v
        ? Number(v.integerValue)
        : 'doubleValue' in v
          ? Number(v.doubleValue)
          : 'stringValue' in v
            ? v.stringValue
            : 'booleanValue' in v
              ? v.booleanValue
              : 'mapValue' in v
                ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fsVal(x)]))
                : null;

const liveSide = s =>
  s && s.average3Darts != null
    ? {
        avg: Number(Number(s.average3Darts).toFixed(2)),
        f9: null,
        t80: s.scores180s ?? 0,
        t140: s.scores140sPlus ?? null,
        t100: s.scores100sPlus ?? null,
        co: s.checkoutPercentage != null ? Number(s.checkoutPercentage) : null,
        hi: s.highestCheckout || null,
      }
    : null;

/** One live match document, slimmed: { id, status: 'live'|'result', legs, sets, stats }. */
function slimLive(doc) {
  if (!doc?.name || !doc.fields) return null;
  return slimLiveData(doc.name.split('/').pop(), Object.fromEntries(Object.entries(doc.fields).map(([k, v]) => [k, fsVal(v)])));
}

/** The same, from plain document data (as pushed by the Firestore client). */
export function slimLiveData(id, f) {
  if (!f) return null;
  const a = liveSide(f.stats?.home),
    b = liveSide(f.stats?.away);
  return {
    id: String(id),
    status: f.status === 'O' ? 'live' : f.status === 'C' ? 'result' : 'upcoming',
    legs: [f.legScore?.home ?? 0, f.legScore?.away ?? 0],
    sets: [f.setScore?.home ?? 0, f.setScore?.away ?? 0],
    leg: f.currentLeg ?? null,
    set: f.currentSet ?? null,
    stats: a || b ? [a, b] : null,
  };
}

/** Live documents for specific matches (one request), as a Map of fixture id to slim match. */
export async function liveMatches(tournamentId, ids) {
  const out = new Map();
  const list = [...new Set(ids.map(String))];
  for (let i = 0; i < list.length; i += 100) {
    const res = await fetchLive(`${LIVE_URL}:batchGet?key=${LIVE_KEY}`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        documents: list.slice(i, i + 100).map(id => `${LIVE_DB}/tournaments/${tournamentId}/matches/${id}`),
        mask: { fieldPaths: LIVE_FIELDS },
      }),
    });
    if (!res.ok) throw new Error(`live ${res.status}`);
    for (const r of await res.json()) {
      const m = slimLive(r.found);
      if (m) out.set(m.id, m);
    }
  }
  return out;
}

/** The score to show from a live match: sets in sets matches, legs otherwise. */
export const liveScore = (m, sets) => (sets ? m.sets : m.legs);

/**
 * Lay live data over a normalised tournament (mutates it). Live scores and
 * stats fill gaps only: an official result or official stats are never replaced.
 * Matches given live stats are flagged statsLive so the page can say so.
 */
export function applyLive(t, live) {
  if (!live?.size) return t;
  for (const s of t.stages)
    for (const f of s.fixtures) {
      const m = live.get(String(f.id));
      if (!m || m.status === 'upcoming') continue;
      // Both tallies: legs in the current set and sets (set play shows both).
      f.liveLegs = m.legs;
      f.liveSets = m.sets;
      f.liveSet = m.set;
      f.liveLeg = m.leg;
      if (f.status !== 'result') {
        const [a, b] = liveScore(m, s.sets);
        f.s1 = a;
        f.s2 = b;
        f.status = m.status;
        if (m.status === 'result') f.winner = a > b ? (f.p1?.id ?? null) : b > a ? (f.p2?.id ?? null) : null;
      }
      if (m.stats && (!f.stats || f.statsLive)) {
        f.stats = m.stats;
        f.statsLive = true;
      }
    }
  return t;
}

const listDocs = async path => {
  const res = await fetchLive(`${LIVE_URL}/${path}?pageSize=300&key=${LIVE_KEY}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`live ${res.status}`);
  return ((await res.json()).documents || []).map(d => ({
    id: d.name.split('/').pop(),
    ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fsVal(v)])),
  }));
};

// Keep the source turns alongside live legs so the same push/REST data can be
// projected at a different TV time each second.
const sourceTurns = new WeakMap();
// REST uses ISO strings, and push uses Firestore Timestamps.
const ms = x =>
  (x == null ? 0 : typeof x === 'string' ? Date.parse(x) : typeof x.toMillis === 'function' ? x.toMillis() : x.seconds ? x.seconds * 1000 : Number(x)) || 0;

/**
 * A leg from its live turn documents. How PDC's scorer writes them: when a
 * player steps up, a turn is added straight away (isComplete false,
 * scoringParticipant = the player throwing, dartsThrown counting up after each
 * dart); it gets its score and isComplete true after the visit. activeParticipant
 * is the *other* player (who throws next). So the thrower is the scorer of an
 * unfinished turn, or the next player after a finished one.
 * @param {any[]} turns
 * @param {number} set
 * @param {number} leg
 * @param {number} [until]
 */
export function legFromTurns(turns, set, leg, until) {
  const sorted = (until === undefined ? turns.slice() : turns.filter(x => ms(x.timestamp) && ms(x.timestamp) <= until)).sort(
    (a, b) => a.globalTurnIndex - b.globalTurnIndex,
  );
  const visits = sorted
    .filter(x => x.isComplete !== false)
    .map(x => ({
      order: x.globalTurnIndex,
      visitNumber: x.globalTurnIndex,
      isParticipant1: x.scoringParticipant === 0,
      // Only a finishing visit can use fewer than three darts. PDC's scorer sometimes
      // saves a 2 on an ordinary visit (a 180 'in two darts'), which threw the counts out.
      score: x.isBust ? 0 : (x.turnScore ?? 0),
      remaining: x.score,
      numberOfDartsThrown: x.score === 0 || x.isCheckout ? x.dartsThrown || 3 : 3,
      isBust: !!x.isBust,
      isCheckout: !!x.isCheckout,
    }));
  const last = sorted[sorted.length - 1];
  const inVisit = last && last.isComplete === false;
  const throwing = !last ? null : inVisit ? (last.scoringParticipant === 0 ? 0 : 1) : last.activeParticipant === 0 ? 0 : 1;
  // When the last dart of this leg went in (ms), for spotting breaks.
  const lastAt = sorted.reduce((t, x) => Math.max(t, ms(x.timestamp)), 0) || null;
  // The visit in progress, as a running total, when PDC's scorer has already saved
  // the score left after the darts so far (it doesn't always: then it's null).
  let running = null;
  if (inVisit && last.dartsThrown > 0 && typeof last.score === 'number') {
    const before = visits.filter(v => v.isParticipant1 === (last.scoringParticipant === 0)).at(-1)?.remaining ?? 501;
    if (last.score < before) running = before - last.score;
  }
  const data = { setNumber: set, legNumber: leg, visits, throwing, dartsIn: inVisit ? Math.min(3, last.dartsThrown || 0) : 0, running, lastAt };
  if (until === undefined) sourceTurns.set(data, sorted);
  return data;
}

/** When the winning dart was saved, if the feed gives it a time. */
export function checkoutAt(leg) {
  const turns = sourceTurns.get(leg);
  return ms(turns?.find(x => x.isComplete !== false && x.score === 0)?.timestamp);
}

/**
 * Play back the visits and the match score together. Once a timed checkout is
 * due, count the win and move to the next leg or set. A recorded match can
 * also establish that an older, untimed checkout has already been shown.
 * @param {any} raw
 * @param {ReturnType<typeof legFromTurns>[]} legs
 * @param {number} due
 * @param {any} recorded
 * @param {(set: number, leg: number) => ReturnType<typeof legFromTurns> | undefined} [recordedLeg]
 */
export function matchAtTime(raw, legs, due, recorded, recordedLeg = (_set, _leg) => undefined) {
  const sets = [0, 0];
  let points = [0, 0];
  const shown = [];
  let status = 'live';
  const latestDatedLeg = legs.findLastIndex(leg =>
    sourceTurns.get(leg)?.some(x => {
      const t = ms(x.timestamp);
      return t > 0 && t <= due;
    }),
  );
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const next = legs[i + 1];
    const result = legResult(leg);
    const wonAt = checkoutAt(leg);
    const recordedWin =
      i < latestDatedLeg ||
      recorded?.status === 'result' ||
      (recorded && (recorded.set || 1) === leg.setNumber && recorded.leg > leg.legNumber) ||
      (recorded && (recorded.set || 1) > leg.setNumber);
    if (result && !wonAt && !recordedWin) return null;
    if (result && (wonAt ? wonAt <= due : recordedWin)) {
      shown.push(leg);
      points[result.winner]++;
      // The last set may finish before the match document advances to a new set.
      if (next ? next.setNumber > leg.setNumber : raw.sets[0] + raw.sets[1] >= leg.setNumber) {
        sets[result.winner]++;
        if (next) points = [0, 0];
      }
      if (!next && raw.status === 'result') status = 'result';
      continue;
    }
    if (!result && next) return null; // the scorer hasn't supplied a checkout for a previous leg
    const turns = sourceTurns.get(leg);
    const completed = turns?.filter(x => x.isComplete !== false);
    if (!completed || completed.some(x => !ms(x.timestamp))) return null;
    const timed = legFromTurns(completed, leg.setNumber, leg.legNumber, due);
    const snapshot = recordedLeg(leg.setNumber, leg.legNumber);
    // A turn document can change in place without a new timestamp. Play its
    // partial darts from observation history, alongside the same completed visits.
    shown.push(snapshot && JSON.stringify(snapshot.visits) === JSON.stringify(timed.visits) ? snapshot : timed);
    break;
  }
  const current = shown.at(-1);
  if (!current) return null;
  return {
    match: { ...raw, status, leg: current.legNumber, set: current.setNumber, legs: points, sets, stats: recorded?.stats ?? null },
    legs: shown,
  };
}

/**
 * The number under a player's throw dot: for the player throwing, the visit in
 * progress as a running total (when the live data has it), and nothing before
 * that (their previous visit goes as soon as the throw comes to them); for the
 * other player, their last visit total in this leg. `leg.holdK` is a player the
 * throw is held on after a 180: their 180 stays until the throw moves on.
 * Returns { n, live } or null.
 */
export function visitShown(leg, k) {
  if (!leg) return null;
  if (leg.throwing === k && leg.holdK !== k) return leg.dartsIn > 0 && leg.running != null ? { n: leg.running, live: true } : null;
  const v = (leg.visits || [])
    .filter(x => x.isParticipant1 === (k === 0))
    .sort((a, b) => a.order - b.order)
    .at(-1);
  return v ? { n: v.isBust ? 'Bust' : v.score, live: false } : null;
}

/** A finished leg's final position: score left each side and who checked out, or null if not won yet. */
export function legResult(leg) {
  const v = (leg?.visits || []).slice().sort((a, b) => a.order - b.order);
  const fin = v.find(x => x.remaining === 0);
  if (!fin) return null;
  const left = p1 => {
    const m = v.filter(x => x.isParticipant1 === p1);
    return m.length ? m[m.length - 1].remaining : 501;
  };
  return { left: [left(true), left(false)], winner: fin.isParticipant1 ? 0 : 1, leg: leg.legNumber };
}

/** How long without a dart counts as a break. Across all 62 matches of the 2026 Grand Slam: normal changes of leg 12-18s typically, longest 48s; the 27 breaks (after every fifth leg in the knockout rounds) ran 4-5¾ minutes. 60s catches every break and leaves a safe margin over the longest normal change. */
const BREAK_AFTER = 60_000;
/**
 * PDC's live data has no break flag, so: a leg with no darts in it yet, and the
 * last dart (end of the previous leg) more than BREAK_AFTER ago.
 * Takes a leg summary (legSummary) or a leg plus the previous leg's lastAt.
 * @param {any} l
 * @param {number | null} [prevLastAt]
 */
export function onBreak(l, prevLastAt = null, now = shownNow()) {
  if (!l || (l.visits || []).length || l.dartsIn) return false;
  const last = l.lastAt || prevLastAt;
  return !!last && now - last > BREAK_AFTER;
}

/** One leg from the live data (REST): legFromTurns of its turn documents. */
export async function liveLeg(tid, mid, set, leg) {
  return legFromTurns(await listDocs(`tournaments/${tid}/matches/${mid}/sets/${set}/legs/${leg}/turns`), set, leg);
}

/**
 * What the tiles need from a leg: score left each side, who's throwing and how many darts are in. `prevFirst` = 0/1 who threw first last leg.
 * @param {any} leg
 * @param {any} m
 * @param {number | null} [prevFirst]
 * @param {number | null} [prevLastAt]
 * @param {any} [prevResult]
 */
export function legSummary(leg, m, prevFirst = null, prevLastAt = null, prevResult = null) {
  const left = p1 => {
    const v = leg.visits.filter(x => x.isParticipant1 === p1);
    return v.length ? v[v.length - 1].remaining : 501;
  };
  // No darts in this leg yet: the throw alternates, so whoever didn't start the last leg starts this one.
  let throwing = leg.throwing;
  if (throwing == null && prevFirst != null) throwing = prevFirst ? 0 : 1;
  return {
    set: m.set || 1,
    leg: m.leg,
    left: [left(true), left(false)],
    throwing,
    dartsIn: leg.dartsIn || 0,
    running: leg.running ?? null,
    visits: leg.visits,
    lastAt: leg.lastAt || prevLastAt || null,
    // Until the new leg's first dart, the leg just won (so a checkout isn't instantly replaced by 501-501).
    held: !leg.visits.length && !leg.dartsIn ? prevResult : null,
  };
}

/**
 * Every leg of a match from the live data, oldest first. Finished legs are kept
 * in `cache` (a Map) so each poll only re-reads the leg being played.
 */
export async function liveLegs(tid, mid, m, cache = new Map(), readLeg = liveLeg) {
  if (!m || m.status === 'upcoming' || m.leg == null) return [];
  const sets = Math.max(1, m.set || 1);
  const want = [];
  for (let s = 1; s <= sets; s++) {
    if (s < sets) {
      const key = `set-${s}`;
      if (!cache.has(key))
        cache.set(
          key,
          (await listDocs(`tournaments/${tid}/matches/${mid}/sets/${s}/legs`))
            .map(d => Number(d.id))
            .filter(Boolean)
            .sort((a, b) => a - b),
        );
      for (const l of cache.get(key)) want.push([s, l]);
    } else for (let l = 1; l <= m.leg; l++) want.push([s, l]);
  }
  const current = want[want.length - 1];
  return Promise.all(
    want.map(async ([s, l]) => {
      const key = `${s}-${l}`;
      const isCurrent = m.status === 'live' && s === current[0] && l === current[1];
      if (!isCurrent && cache.has(key)) return cache.get(key);
      const leg = await readLeg(tid, mid, s, l);
      // Keep only legs that have been won: a leg read just before its checkout was
      // saved would otherwise stay "in play" for the rest of the match.
      if (!isCurrent && leg.visits.some(v => v.remaining === 0)) cache.set(key, leg);
      return leg;
    }),
  );
}

/** The leg in play: what each player needs and who is throwing. */
export async function liveCurrentLeg(tid, m) {
  if (!m || m.status !== 'live' || !m.leg) return null;
  const leg = await liveLeg(tid, m.id, m.set || 1, m.leg);
  let prevFirst = null,
    prevLastAt = null,
    prevResult = null;
  // No darts yet in this leg: the previous leg says who starts and when the last dart went in.
  if ((leg.throwing == null || !leg.visits.length) && m.leg > 1) {
    const prev = await liveLeg(tid, m.id, m.set || 1, m.leg - 1).catch(() => null);
    if (prev?.visits[0]) prevFirst = prev.visits[0].isParticipant1 ? 0 : 1;
    prevLastAt = prev?.lastAt ?? null;
    prevResult = legResult(prev);
  }
  return legSummary(leg, m, prevFirst, prevLastAt, prevResult);
}
