// Match centre demo (/match?demo=match, add &speed=2 to play faster): two made-up matches played dart by dart on a loop,
// through the page's real drawing code, to see every state working: before the match, the
// leg in play (a dot per dart thrown, visit cards, the throw changing hands), leg, set and match flashes,
// 180 stickers, the stats, charts and leg table, then the result.
// Never on the live site: only on the preview site and local copies.
import type { Fixture, Leg, LiveMatch, Participant, PlayerStats, Timeline, Visit } from '../../lib/pdc-types';

// Off only on the live site itself (ochenews.com and www): preview.ochenews.com is a subdomain, so not a suffix match.
export const demoOn = () => new URLSearchParams(location.search).get('demo') === 'match' && !/^(www\.)?ochenews\.com$/.test(location.hostname);

/** How often the page redraws in the demo (ms): one step of the script below each time. &speed=2 plays twice as fast. */
export const DEMO_TICK = Math.round(650 / Math.min(8, Math.max(0.25, Number(new URLSearchParams(location.search).get('speed')) || 1)));

interface Spec {
  id: string;
  tournament: { tournamentID?: number; name: string };
  stage: string;
  sets: number; // 0: a legs match
  legsPerSet: number; // first to ceil(n/2)
  p: [Participant, Participant];
  avg: [number, number]; // how well each plays (three-dart average)
  seed: number;
}

const SPECS: Spec[] = [
  {
    id: 'demo-sets',
    tournament: { tournamentID: 10873, name: '2026 World Championship' },
    stage: 'Demo · Last 128',
    sets: 3,
    legsPerSet: 3,
    p: [
      { participantID: 40676, firstName: 'Luke', lastName: 'Littler', participantSlug: 'luke-littler', countryCode: 'GB-ENG', ranking: 1 },
      { participantID: 11109, firstName: 'Christian', lastName: 'Kist', participantSlug: 'christian-kist', countryCode: 'NL', ranking: 81 },
    ],
    avg: [101, 91],
    seed: 7,
  },
  {
    id: 'demo-legs',
    tournament: { name: 'Demo Players Championship' },
    stage: 'Demo · Quarter-final',
    sets: 0,
    legsPerSet: 7,
    p: [
      { participantID: 32102, firstName: 'Luke', lastName: 'Humphries', participantSlug: 'luke-humphries', countryCode: 'GB-ENG', ranking: 2 },
      { participantID: 11788, firstName: 'Gerwyn', lastName: 'Price', participantSlug: 'gerwyn-price', countryCode: 'GB-WLS', ranking: 9 },
    ],
    avg: [97, 96],
    seed: 21,
  },
];

// A small repeatable random number generator, so each loop plays the same match.
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

/** One visit: total scored, the three darts (for the running total), darts thrown, bust. */
interface Throw {
  score: number;
  darts: number[];
  bust: boolean;
}

function visit(r: () => number, left: number, avg: number): Throw {
  const split = (s: number, n = 3): number[] => {
    if (s === 180) return [60, 60, 60];
    const d: number[] = [];
    let rest = s;
    for (let i = n; i > 0; i--) {
      const v = i === 1 ? rest : Math.min(60, Math.max(0, Math.round((rest / i) * (0.6 + r() * 0.8))));
      d.push(v);
      rest -= v;
    }
    return d.map(x => Math.min(60, x));
  };
  // A checkout: more likely the lower the score, and for the better player.
  const can = left <= 170 && ![169, 168, 166, 165, 163, 162, 159].includes(left);
  const chance = left <= 40 ? 0.5 : left <= 100 ? 0.32 : left <= 130 ? 0.16 : 0.08;
  if (can && r() < chance * (avg / 95)) {
    const darts = left <= 40 ? (r() < 0.6 ? 1 : 2) : left <= 110 ? (r() < 0.5 ? 2 : 3) : 3;
    return { score: left, darts: split(left, darts), bust: false };
  }
  if (left <= 60 && r() < 0.12) return { score: 0, darts: [Math.min(40, left), 20, 0], bust: true };
  // Scoring visits: 180s, ton-forties and tons, else a spread around the average.
  const x = r();
  let s = x < 0.05 * (avg / 95) ? 180 : x < 0.18 ? 140 : x < 0.38 ? 100 + Math.floor(r() * 4) * 5 : Math.round(avg * (0.45 + r() * 0.6));
  if (left <= 170) s = Math.min(s, Math.max(0, left - 2 - Math.floor(r() * 40))); // set up a finish
  if (left - s < 2) s = Math.max(0, left - 32);
  return { score: s, darts: split(s), bust: false };
}

/** A frame of the demo: what the page would get from the PDC at one moment. */
interface Frame {
  status: 'Fixture' | 'Live' | 'Result';
  legs: Leg[];
  score: [number, number];
  setLegs: [number, number];
  set: number;
  leg: number;
  winner: 0 | 1 | null;
}

/** Plays a whole match and records a frame for every step the page should show. */
function play(sp: Spec): Frame[] {
  const r = rng(sp.seed);
  const frames: Frame[] = [];
  const legs: Leg[] = [];
  const snap = (f: Partial<Frame>, n = 1) => {
    const fr: Frame = { status: 'Live', legs: structuredClone(legs), score: [0, 0], setLegs: [0, 0], set: 1, leg: 1, winner: null, ...f };
    for (let i = 0; i < n; i++) frames.push(fr);
  };
  for (let i = 0; i < 7; i++) snap({ status: 'Fixture', legs: [] });
  const toWinSets = Math.ceil((sp.sets || 1) / 2),
    toWinLegs = Math.ceil(sp.legsPerSet / 2);
  const score: [number, number] = [0, 0];
  let set = 1,
    starterSet = 0;
  for (;;) {
    const setLegs: [number, number] = [0, 0];
    let legNo = 1,
      starter = starterSet;
    while (setLegs[0] < toWinLegs && setLegs[1] < toWinLegs) {
      const leg: Leg = { setNumber: set, legNumber: legNo, visits: [], throwing: starter, dartsIn: 0, running: 0 };
      legs.push(leg);
      const left = [501, 501];
      let k = starter,
        order = 1,
        won: number | null = null;
      const base = () => ({ score: [...score] as [number, number], setLegs: [...setLegs] as [number, number], set, leg: legNo });
      snap(base(), 2);
      while (won == null) {
        const v = visit(r, left[k], sp.avg[k]);
        // Dart by dart: the running total under the throw dot.
        let run = 0;
        for (let d = 0; d < v.darts.length - 1; d++) {
          run += v.darts[d];
          Object.assign(leg, { throwing: k, dartsIn: d + 1, running: run });
          snap(base());
        }
        left[k] -= v.bust ? 0 : v.score;
        const vis: Visit = {
          order: order++,
          isParticipant1: k === 0,
          score: v.bust ? 0 : v.score,
          remaining: left[k],
          isBust: v.bust,
          numberOfDartsThrown: v.darts.length,
        };
        leg.visits.push(vis);
        if (left[k] === 0) won = k;
        k = 1 - k;
        Object.assign(leg, { throwing: won == null ? k : null, dartsIn: 0, running: 0 });
        snap(base(), won == null ? (v.score === 180 ? 4 : 1) : 1);
      }
      setLegs[won]++;
      const setWon = setLegs[won] >= toWinLegs;
      if (setWon && sp.sets) score[won]++;
      if (!sp.sets) score[won] = setLegs[won];
      const over = sp.sets ? score[won] >= toWinSets : setWon;
      // Hold on the won leg for the flash, then the next leg (or the result).
      snap({ ...base(), score: [...score] as [number, number], setLegs: setWon && sp.sets ? [0, 0] : ([...setLegs] as [number, number]) }, over ? 3 : 6);
      if (over) {
        snap({ status: 'Result', score: [...score] as [number, number], setLegs: [0, 0], set, leg: legNo, winner: won as 0 | 1 }, 16);
        return frames;
      }
      starter = 1 - starter;
      legNo++;
    }
    set++;
    starterSet = 1 - starterSet;
  }
}

const stats = (legs: Leg[], k: number): PlayerStats => {
  const me = legs.flatMap(l => (l.visits || []).filter(v => v.isParticipant1 === (k === 0)));
  const darts = me.reduce((n, v) => n + (v.numberOfDartsThrown || 0), 0);
  const pts = me.reduce((n, v) => n + (v.score || 0), 0);
  const first9 = legs.flatMap(l => (l.visits || []).filter(v => v.isParticipant1 === (k === 0)).slice(0, 3));
  const outs = me.filter(v => v.remaining === 0);
  const tries = me.filter((_v, i, a) => (i ? a[i - 1].remaining! : 501) <= 170).length;
  return {
    threeDartAverage: darts ? Math.round((pts / darts) * 300) / 100 : null,
    first9Average: first9.length ? Math.round((first9.reduce((n, v) => n + (v.score || 0), 0) / first9.length) * 100) / 100 : null,
    score180: me.filter(v => v.score === 180).length,
    score140plus: me.filter(v => (v.score ?? 0) >= 140 && (v.score ?? 0) < 180).length,
    score100plus: me.filter(v => (v.score ?? 0) >= 100 && (v.score ?? 0) < 140).length,
    checkoutPercentage: tries ? Math.round((outs.length / tries) * 1000) / 10 : 0,
    highestCheckout: Math.max(0, ...outs.map(v => v.score || 0)),
  };
};

const plays = SPECS.map(play);
const started = Date.now();

/** What the page gets right now: the fixture, its timeline and the live match, as from the PDC. */
export function demoFrame(): { fd: { data: Fixture }; t: { data: Timeline }; m: LiveMatch | null; id: string } {
  const total = plays.reduce((n, p) => n + p.length, 0);
  let i = Math.floor((Date.now() - started) / DEMO_TICK) % total,
    which = 0;
  while (i >= plays[which].length) i -= plays[which++].length;
  const sp = SPECS[which],
    fr = plays[which][i];
  const now = new Date(Date.now() + 3600_000).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const fd = {
    data: {
      id: sp.id,
      attributes: {
        fixtureID: sp.id,
        status: fr.status,
        startDate: today,
        startTime: fr.status === 'Fixture' ? `${now}:00` : '19:15:00',
        participant1: sp.p[0],
        participant2: sp.p[1],
        participant1Score: fr.status === 'Fixture' ? undefined : fr.score[0],
        participant2Score: fr.status === 'Fixture' ? undefined : fr.score[1],
        winnerParticipantID: fr.winner == null ? undefined : sp.p[fr.winner].participantID,
        tournament: sp.tournament,
        tournamentID: sp.tournament.tournamentID,
        tournamentStage: { numberOfSets: sp.sets, numberOfLegsPerSet: sp.legsPerSet, twoClearLegsToWin: false, stage: { name: sp.stage } },
      },
    },
  };
  // A finished leg has no throw; a leg in play stamps "now" as its last dart (so it never reads as a break).
  const legs = fr.legs.map(l => ({ ...l, lastAt: Date.now() }));
  const t = {
    data: {
      attributes: {
        legs,
        stage: { numberOfSets: sp.sets },
        fixtureMeta: legs.length ? { participant1Data: stats(legs, 0), participant2Data: stats(legs, 1) } : undefined,
      },
    },
  };
  const m: LiveMatch | null =
    fr.status === 'Fixture'
      ? null
      : {
          id: sp.id,
          status: fr.status === 'Live' ? 'live' : 'result',
          set: fr.set,
          leg: fr.leg,
          legs: fr.setLegs,
          sets: sp.sets ? fr.score : undefined,
        };
  return { fd, t, m, id: sp.id };
}
