// The live race: rankings re-worked while a ranking event is being played (see the
// section comment below), and which events' money counts or is about to drop off.
import { isPlaceholder, playerName } from './feed.mjs';

// ---------------------------------------------------------------------------
// Live race: the official list is only republished after each ranking event.
// While one is being played, money from the same event two years ago is about
// to expire and is replaced by what players have already guaranteed this time.
// projected = official − previous edition prize + prize guaranteed so far.
// ---------------------------------------------------------------------------

/** Tournament types that count towards the PDC Order of Merit. */
export const RANKED_TYPES = ['1', '4', '6', '7', '9', '14', '15', '29', '30'];
const typeOf = t => String(t?.tournamentTypeID ?? t?.type?.tournamentTypeID ?? '');
// Qualifying rounds played as a separate event whose money counts: the World
// Masters preliminary rounds (the last 64, 32 and 16 of the qualifiers).
const RANKED_QUALIFIERS = /Winmau World Masters \(Preliminary\)/i;
/**
 * Whether an event counts towards the Order of Merit: the usual ranking types,
 * the World Masters (type 19) and its preliminary rounds, plus any event the
 * feed marks as ranked. The feed's flag alone is not enough: it marks the UK
 * Open and the 2025 World Masters as unranked, and both count.
 */
export const isRankedEvent = t => RANKED_TYPES.includes(typeOf(t)) || typeOf(t) === '19' || RANKED_QUALIFIERS.test(t?.name || '') || t?.isRanked === true;

// The feed gives each stage's prize for losing there, but not the winner's
// prize. Known winner prizes are listed (checked against the official
// rankings); any other edition is worked out from the runner-up prize with the
// ratio for that kind of event (below) and marked as estimated.
const WINNER_PRIZE = {
  '2024 Grand Slam of Darts': 150000,
  '2025 Grand Slam of Darts': 150000,
  '2026 Grand Slam of Darts': 200000,
  '2024 World Championship': 500000,
  '2025 World Championship': 500000,
  '2026 World Championship': 1000000,
  '2024 World Matchplay': 200000,
  '2025 World Matchplay': 200000,
  '2024 World Grand Prix': 120000,
  '2024 European Championship': 120000,
  '2024 Players Championship Finals': 120000,
  '2024 UK Open': 110000,
  // 2026 prize funds (published): £750k for the UK Open, Grand Prix, European
  // Championship and PC Finals, £1m for the Matchplay, £500k for the Masters.
  // The winner's share is the fund less every other prize in the feed.
  '2025 Winmau World Masters': 100000,
  '2026 Winmau World Masters': 100000,
  '2026 UK Open': 120000,
  '2026 World Matchplay': 225000,
  '2026 World Grand Prix': 150000,
  '2026 European Championship': 150000,
  '2026 Players Championship Finals': 130000,
};
// Winner's prize ÷ runner-up's prize for each ranking event type, from the
// PDC's prize structures, for editions not listed above.
const WINNER_RATIO = {
  1: 2.5, // World Championship (£1m / £400k)
  9: 2, // Grand Slam (£200k / £100k)
  15: 2, // World Matchplay (£200k / £100k)
  6: 2, // World Grand Prix
  7: 2, // European Championship
  30: 2, // Players Championship Finals
  4: 2.2, // UK Open (£110k / £50k)
  29: 1.5, // Players Championship (floor)
  14: 2.5, // European Tour
  19: 2, // World Masters
};
// Winner's prize by type from a given season, where the ratio changed.
const WINNER_FROM = { 14: [[2026, 35000]] };
const winnerPrize = (a, runnerUp) => {
  if (a.name in WINNER_PRIZE) return { amount: WINNER_PRIZE[a.name], estimated: false };
  const ty = typeOf(a),
    fixed = (WINNER_FROM[ty] || []).filter(([y]) => Number(a.seasonID) >= y).pop();
  if (fixed) return { amount: fixed[1], estimated: false };
  return { amount: Math.round(runnerUp * (WINNER_RATIO[ty] ?? 2)), estimated: true };
};
// Group stages where the feed gives one prize for the whole stage but the PDC
// pays by finishing place (checked against the official rankings): `prize`
// replaces the feed's group prize for that place, `bonus` is added on top
// (also for players who went through). Places not listed get the feed's.
const GROUP_PLACE_PRIZE = {
  9: [
    // Grand Slam to 2025: 8 groups of four, top two through.
    { from: 0, to: 2025, size: 4, prize: { 3: 8000 }, bonus: { 1: 3500 } },
    // Grand Slam from 2026: 16 groups of three, only the winner goes through.
    { from: 2026, to: 9999, size: 3, prize: { 2: 12500, 3: 5000 } },
  ],
};
/** Split a group stage's fixtures into its groups (the feed can list all groups as one stage). */
function splitGroups(fixtures) {
  const adj = new Map(),
    key = q => String(q.participantID);
  for (const f of fixtures)
    for (const [a, b] of [
      [f.participant1, f.participant2],
      [f.participant2, f.participant1],
    ])
      (adj.get(key(a)) || adj.set(key(a), new Set()).get(key(a))).add(key(b));
  const seen = new Set(),
    groups = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const members = new Set(),
      todo = [start];
    while (todo.length) {
      const x = todo.pop();
      if (seen.has(x)) continue;
      seen.add(x);
      members.add(x);
      adj.get(x).forEach(y => todo.push(y));
    }
    groups.push(fixtures.filter(f => members.has(key(f.participant1))));
  }
  return groups;
}

// Order of the rounds, from their names: the feed's cupRound numbers are not
// always in playing order (the UK Open's early rounds are numbered 7, 8, 9 for
// the last 160, 128 and 96). 1 = final, 2 = semi-final, ...; group stages 99.
/** Players in a knockout round, from its name (null for a group or league stage). @param {string} name @returns {number | null} */
const roundSize = name => {
  if (/^final$/i.test(name)) return 2;
  if (/semi/i.test(name)) return 4;
  if (/quarter/i.test(name)) return 8;
  const l = /last (\d+)/i.exec(name);
  if (l) return Number(l[1]);
  if (/first round|round 1\b/i.test(name)) return 1e6;
  return null; // group or league stage
};
function stageOrders(stages) {
  const ko = stages.filter(s => roundSize(s.stage?.name || '')).sort((x, y) => (roundSize(x.stage.name) ?? 0) - (roundSize(y.stage.name) ?? 0));
  const ord = new Map(ko.map((s, i) => [s, i + 1]));
  return s => ord.get(s) ?? 99;
}

/** Finishing places in a round-robin group: wins, then leg difference, legs won, head-to-head. */
function groupPlaces(fixtures) {
  const t = new Map();
  for (const f of fixtures)
    for (const [q, s, o] of [
      [f.participant1, f.participant1Score, f.participant2Score],
      [f.participant2, f.participant2Score, f.participant1Score],
    ]) {
      if (isPlaceholder(q)) continue;
      const id = String(q.participantID),
        r = t.get(id) || { id, w: 0, ld: 0, lf: 0 };
      if (String(f.winnerParticipantID) === id) r.w++;
      r.ld += (Number(s) || 0) - (Number(o) || 0);
      r.lf += Number(s) || 0;
      t.set(id, r);
    }
  const h2h = (a, b) => {
    const f = fixtures.find(f => [String(f.participant1?.participantID), String(f.participant2?.participantID)].sort().join() === [a, b].sort().join());
    return f?.winnerParticipantID ? (String(f.winnerParticipantID) === a ? -1 : 1) : 0;
  };
  return new Map([...t.values()].sort((a, b) => b.w - a.w || b.ld - a.ld || b.lf - a.lf || h2h(a.id, b.id)).map((r, i) => [r.id, i + 1]));
}

// European Tour seeds who lose their opening match are paid, but the money
// does not count towards the rankings (seasons listed; checked against the
// official two-year totals and the PDC's 2026 European Tour list). The feed
// does not mark seeds; the seed is listed first in their opening fixture.
const SEED_OPENING_LOSS_UNRANKED = { 14: [2025, 2026, 2027] };

/**
 * A stage's fixtures without stale draw slots: the feed can keep the original
 * draw ("Noppert v (to be decided)") next to the real fixture. A half-empty
 * fixture is dropped only when its player has a full one in the same round;
 * during an event it is how a player waiting for an opponent shows up.
 */
function stageFixtures(s) {
  const fx = s.fixtures || [];
  const full = new Set();
  for (const f of fx)
    if (!isPlaceholder(f.participant1) && !isPlaceholder(f.participant2)) {
      full.add(String(f.participant1.participantID));
      full.add(String(f.participant2.participantID));
    }
  return fx.filter(f => {
    const a = isPlaceholder(f.participant1),
      b = isPlaceholder(f.participant2);
    if (!a && !b) return true;
    const p = a ? f.participant2 : f.participant1;
    return !(a && b) && !full.has(String(p?.participantID));
  });
}

/**
 * Ranking money per player from a tournament payload's attributes.
 * Completed rounds count in full; for an event in progress a player still in it
 * is credited with the prize for the furthest round they are guaranteed.
 * Returns Map<pid, { amount, round, alive, estimated }>.
 */
export function eventPrizes(a) {
  const all = a.stages || [];
  const stageOrder = stageOrders(all);
  const stages = [...all].sort((x, y) => stageOrder(y) - stageOrder(x));
  const byCup = new Map(stages.map(s => [stageOrder(s), s]));
  const ty = typeOf(a),
    season = Number(a.seasonID);
  const out = new Map();
  const inStage = (s, id) => (s.fixtures || []).find(x => [x.participant1, x.participant2].some(q => String(q?.participantID) === id));
  for (const s of stages) {
    const comp = Number(s.compensationValue) || 0;
    for (const f of stageFixtures(s)) {
      for (const p of [f.participant1, f.participant2]) {
        if (isPlaceholder(p)) continue;
        const id = String(p.participantID);
        const rec = out.get(id) || { amount: 0, round: s.stage?.name || '', order: 999, alive: true, name: playerName(p) };
        const ord = stageOrder(s);
        if (ord <= rec.order) {
          rec.order = ord;
          rec.amount = Math.max(rec.amount, comp);
          rec.round = s.stage?.name || rec.round;
          const decided = !!f.winnerParticipantID;
          const won = decided && String(f.winnerParticipantID) === id;
          rec.alive = !decided || won || ord === 99;
          if (won && ord === 1 && RANKED_QUALIFIERS.test(a.name || '')) {
            // Through to the main draw: their money comes from there.
            rec.amount = 0;
            rec.round = 'Qualified';
          } else if (won && ord === 1) {
            const w = winnerPrize(a, comp);
            rec.amount = w.amount;
            rec.round = 'Winner';
            rec.estimated = w.estimated;
          } else if (won && ord < 99 && byCup.has(ord - 1) && !inStage(byCup.get(ord - 1), id)) {
            // Won this round, next round not drawn yet: guaranteed the next round's prize.
            const next = byCup.get(ord - 1);
            rec.amount = Math.max(rec.amount, Number(next.compensationValue) || 0);
            rec.round = next.stage?.name || rec.round;
          }
        }
        out.set(id, rec);
      }
    }
  }
  // Group stages paid by finishing place, once every match in the group is played.
  const gp = (GROUP_PLACE_PRIZE[ty] || []).find(r => season >= r.from && season <= r.to);
  if (gp)
    for (const s of all.filter(s => stageOrder(s) === 99)) {
      const real = stageFixtures(s).filter(f => !isPlaceholder(f.participant1) && !isPlaceholder(f.participant2));
      for (const fx of splitGroups(real)) {
        if (fx.some(f => !f.winnerParticipantID)) continue;
        const places = groupPlaces(fx);
        if (places.size !== gp.size) continue;
        for (const [id, place] of places) {
          const r = out.get(id);
          if (!r) continue;
          if (r.order === 99 && gp.prize?.[place] != null) r.amount = gp.prize[place];
          if (gp.bonus?.[place]) r.amount += gp.bonus[place];
        }
      }
    }
  // Once the knockout draw has players in it, anyone whose best round is a
  // group or league stage has been knocked out.
  const koDrawn = stages.some(st => stageOrder(st) < 99 && (st.fixtures || []).some(f => !isPlaceholder(f.participant1) || !isPlaceholder(f.participant2)));
  if (koDrawn) for (const rec of out.values()) if (rec.order === 99) rec.alive = false;
  // Seeds who lose their opening match: paid, but not ranking money.
  if (SEED_OPENING_LOSS_UNRANKED[ty]?.includes(season)) {
    const first = new Map(); // player -> [their earliest fixture, its stage]
    for (const s of stages)
      for (const f of stageFixtures(s))
        for (const p of [f.participant1, f.participant2])
          if (!isPlaceholder(p) && !first.has(String(p.participantID))) first.set(String(p.participantID), [f, s]);
    const opening = stages.find(s => stageOrder(s) < 99 && stageFixtures(s).length);
    for (const [id, [f, s]] of first) {
      const r = out.get(id);
      if (!r || !f.winnerParticipantID || String(f.winnerParticipantID) === id) continue;
      // A seed either had a bye past the opening round or is listed first in it.
      const bye = s !== opening,
        p1 = String(f.participant1?.participantID) === id;
      if (bye || p1) {
        r.amount = 0;
        r.unranked = true;
      }
    }
  }

  return out;
}

/**
 * Re-rank the official list for a ranked event in progress.
 * official: normaliseRankings() output; current/previous: tournament attributes.
 */
/** Money coming off per player: Map<pid, { amount, estimated, events: [{ name, amount, round }] }>. */
/** @param {any} dropping @param {Record<string, string>} [countsFrom] */
export function expiringMap(dropping, countsFrom = {}) {
  const lose = new Map();
  for (const d of /** @type {any[]} */ ([]).concat(dropping || []))
    for (const [id, r] of eventPrizes(d)) {
      if (!r.amount) continue;
      // Money earned before the player's ranking money was reset is not in their total.
      if (countsFrom[id] && (d.endDate || '') < countsFrom[id]) continue;
      const l = lose.get(id) || { amount: 0, estimated: false, events: [] };
      l.amount += r.amount;
      l.estimated ||= !!r.estimated;
      l.events.push({ name: d.name, amount: r.amount, round: r.round });
      lose.set(id, l);
    }
  return lose;
}

export function liveRace(official, current, dropping) {
  return liveRaceWith(official, current, expiringMap(dropping));
}

/**
 * The live race from a precomputed expiring map (a Map, or a plain object from JSON).
 * current: the event in progress (tournament attributes) or null.
 * settled: money from finished events not yet in the official list ({ pid: { amount, name } }).
 */
export function liveRaceWith(official, current, expiring, settled = {}) {
  const lose = expiring instanceof Map ? expiring : new Map(Object.entries(expiring || {}));
  const gain = current ? eventPrizes(current) : new Map();
  for (const [id, s] of Object.entries(settled || {})) {
    const g = gain.get(id);
    gain.set(
      id,
      g ? { ...g, amount: g.amount + s.amount, earlier: s.amount } : { amount: s.amount, earlier: s.amount, name: s.name, round: null, alive: null },
    );
  }
  const list = official.map(p => {
    const g = gain.get(p.id),
      l = lose.get(p.id);
    const plus = g?.amount || 0,
      minus = l?.amount || 0;
    return {
      ...p,
      official: p.money,
      money: p.money - minus + plus,
      plus,
      minus,
      expiring: l?.events || [],
      round: g?.round || null,
      alive: g ? g.alive : null,
      estimated: !!l?.estimated,
    };
  });
  // Players who are not on the list yet but have earned money this event.
  for (const [id, g] of gain)
    if (g.amount && !official.some(p => p.id === id))
      list.push({ id, name: g.name, money: g.amount, official: 0, plus: g.amount, minus: 0, expiring: [], round: g.round, alive: g.alive, pos: null });
  // Level on money: the PDC lists the player who has just gained more first,
  // then keeps the previous order (checked against its published lists).
  list.sort((x, y) => y.money - x.money || y.plus - y.minus - (x.plus - x.minus) || (x.pos ?? 1e9) - (y.pos ?? 1e9));
  list.forEach((p, i) => {
    p.live = i + 1;
    p.move = p.pos ? p.pos - p.live : null;
  });
  return list;
}

/** The day 104 weeks after a date: when the PDC drops an event's money. */
export const plus104 = d => new Date(Date.parse(d + 'T12:00:00Z') + 728 * 864e5).toISOString().slice(0, 10);

/**
 * Ranking events whose money is not in the official list yet: those carried
 * over from the last run, plus any played since then. When the PDC has
 * republished its list (the official figures changed), events that had
 * finished are in it now; one still being played stays.
 * idx: ranked events (index rows); prevIds: pending ids from the last run;
 * since: the date of the last run.
 * @param {any[]} idx
 * @param {string[]} prevIds
 * @param {{ day: string, since: string, republished?: boolean, includedIds?: Set<string> | null }} opts
 */
export function pendingEvents(idx, prevIds, { day, since, republished, includedIds = null }) {
  const byId = new Map(idx.map(t => [t.id, t]));
  // An event that hasn't started isn't pending (it can be, briefly, when the PDC's dates were wrong).
  let pending = prevIds.map(id => byId.get(id)).filter(t => t && t.startDate <= day);
  // includedIds: the events the republished list was found to include (see
  // eventsIncluded); without it, every event that had finished is assumed in.
  if (republished) pending = includedIds ? pending.filter(t => !includedIds.has(t.id)) : pending.filter(t => t.endDate >= day);
  const from = republished || since > day ? day : since;
  for (const t of idx) if (t.fixtureCount > 0 && t.startDate <= day && t.endDate >= from && !pending.includes(t)) pending.push(t);
  return pending.sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/**
 * Events whose 104 weeks run out after one date and on or before another: the
 * money that comes off when the official list moves on from `after` to `upTo`.
 */
export const eventsDroppingBetween = (idx, after, upTo) => idx.filter(t => t.fixtureCount > 0 && plus104(t.endDate) > after && plus104(t.endDate) <= upTo);

/**
 * After the PDC republishes its rankings: how many of the events that were
 * pending (in date order) the new list includes. The PDC adds events in the
 * order they are played, so it tries none, the first, the first two, … and
 * keeps the count whose predicted totals match the most players.
 * prevMoney: { pid: money } from the previous official list.
 * steps: one per pending event, in order: { gain: Map pid → money it adds,
 * lose: Map pid → money that came off with it }.
 * Returns { included, scores } (scores[k] = players matching with k events in).
 */
export function eventsIncluded(prevMoney, official, steps) {
  const delta = new Map();
  const score = () => official.filter(p => (prevMoney[p.id] ?? 0) + (delta.get(p.id) || 0) === p.money).length;
  const scores = [score()];
  for (const s of steps) {
    for (const [id, a] of s.gain) delta.set(id, (delta.get(id) || 0) + a);
    for (const [id, a] of s.lose) delta.set(id, (delta.get(id) || 0) - a);
    scores.push(score());
  }
  let included = 0;
  scores.forEach((v, k) => {
    if (v > scores[included]) included = k;
  }); // a tie keeps fewer events in
  return { included, scores };
}

/**
 * Events whose money comes off with the pending events: the PDC drops an
 * event's money exactly 104 weeks after it was played, and the official list
 * already reflects everything up to the last event it includes.
 * idx: ranked events (index rows); pending: index rows not yet in the list.
 */
export function eventsDropping(idx, pending, today) {
  if (!pending.length) return [];
  const ids = new Set(pending.map(t => t.id));
  const lastIncluded =
    idx
      .filter(t => !ids.has(t.id) && t.fixtureCount > 0 && t.endDate < today)
      .map(t => t.endDate)
      .sort()
      .pop() || '0000';
  const upTo = pending
    .map(t => t.endDate)
    .sort()
    .pop();
  return idx.filter(t => t.fixtureCount > 0 && plus104(t.endDate) > lastIncluded && plus104(t.endDate) <= upTo);
}

/**
 * When each player's ranking money starts counting, where it is not the start
 * of the two-year window. Players who lose their Tour Card (or never had one)
 * and win it back start again from nothing, so older money is not in their
 * total. Candidates come from matching each player's official total against
 * their money since each season start (Q-School is in January); see acceptReset.
 * totals: Map<pid, [{ endDate, amount }]> for every ranked event in the window.
 * Returns { pid: { from, removed, err } }.
 */
export function resetCandidates(official, totals, seasonStarts) {
  const out = {};
  for (const p of official) {
    const ev = totals.get(p.id) || [];
    const from = d => ev.reduce((s, e) => s + (e.endDate >= d ? e.amount : 0), 0);
    const all = from('0000'),
      base = Math.abs(all - p.money);
    let best = null;
    for (const d of seasonStarts) {
      const removed = all - from(d),
        err = Math.abs(from(d) - p.money);
      if (removed >= 1000 && err < (best?.err ?? base) && err <= Math.max(1000, base * 0.25)) best = { from: d, removed, err };
    }
    if (best) out[p.id] = best;
  }
  return out;
}

/**
 * Whether a reset candidate is real: the player had no Tour Card in the season
 * before it or the season it starts (tourCardYears from the player feed), or
 * the evidence is strong (£20k+ explained to within £1,000; a card won back at
 * Q-School straight away can look unbroken in the feed).
 */
export const acceptReset = (c, tourCardYears = []) => {
  const y = Number(c.from.slice(0, 4)),
    years = tourCardYears.map(Number);
  return !years.includes(y - 1) || !years.includes(y) || (c.removed >= 20000 && c.err <= 1000);
};
