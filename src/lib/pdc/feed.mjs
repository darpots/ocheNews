// The PDC's public feeds: addresses, broadcasters, names, tournaments, rankings,
// countries and flags, match stats, and short labels for events and formats.
// Plain JS so both the Node refresh scripts and the browser can use it.
import { ukDate } from '../html.mjs';
import SCHEDULES from '../../data/schedules.json' with { type: 'json' };

export const API = {
  tournaments: 'https://tournaments.darts.web.gc.pdcservices.co.uk/v2/',
  rankings: 'https://rankings.darts.web.gc.pdcservices.co.uk/v2/',
  participants: 'https://participants.darts.web.gc.pdcservices.co.uk/v2/',
  images: 'https://images.gc.pdcservices.co.uk/',
};

// Which UK broadcaster covers each PDC tournament type (tournamentTypeID).
// Sky Sports: World Championship, Premier League, Matchplay, Grand Prix,
// Grand Slam, World Cup. ITV: UK Open, European Championship, Players
// Championship Finals, Masters, World Series events + Finals.
// PDCTV: European Tour. Unmapped televised types are reported by the
// refresh job so a human can add them here.
export const BROADCASTERS = {
  1: 'sky', // World Championship
  3: 'sky', // Premier League nights
  54: 'sky', // Premier League play-offs
  6: 'sky', // World Grand Prix
  9: 'sky', // Grand Slam of Darts
  15: 'sky', // World Matchplay
  17: 'sky', // World Cup of Darts
  4: 'itv', // UK Open
  7: 'itv', // European Championship
  19: 'itv', // The Masters
  30: 'itv', // Players Championship Finals
  18: 'itv', // World Series events and Finals
  14: 'pdctv', // European Tour
};

/**
 * The UK channel for a tournament: the map above, or, for a televised event of a
 * type not in it yet, a guess from its name (the refresh job also opens an issue
 * so the guess can be confirmed). Works on feed attributes or list rows.
 */
export function broadcasterFor(a) {
  const type = a?.type?.tournamentTypeID ?? a?.tournamentTypeID;
  if (BROADCASTERS[type]) return BROADCASTERS[type];
  const cat = a?.category?.tournamentCategoryID ?? a?.tournamentCategoryID;
  if (!a?.isTelevised || !['2', '3'].includes(String(cat))) return null;
  return guessBroadcaster(a.name || '');
}
/** Name-based guess for a televised event type the map doesn't know; 'tv' (channel to be confirmed) when the name doesn't say. */
function guessBroadcaster(name) {
  if (/world championship|premier league|matchplay|world grand prix|grand slam|world cup/i.test(name)) return 'sky';
  if (/uk open|european championship|\bmasters\b|players championship finals|world series/i.test(name)) return 'itv';
  if (/\bET\d+\b|european tour/i.test(name)) return 'pdctv';
  return 'tv';
}

export const BROADCASTER_INFO = {
  sky: { label: 'Sky Sports', short: 'Sky', logo: '/brand/sky-sports.svg', w: 72, h: 15 },
  itv: { label: 'ITV', short: 'ITV', logo: '/brand/itv.svg', w: 36, h: 18 },
  pdctv: { label: 'PDCTV', short: 'PDCTV', logo: '/brand/pdctv.webp', w: 45, h: 13 },
  // A new televised event whose UK channel isn't confirmed yet.
  tv: { label: 'TV (channel to be confirmed)', short: 'TV', logo: null, w: 0, h: 0 },
};

/** Broadcaster logo badge (HTML string), shared by build-time pages and browser scripts. */
export function tvBadge(b) {
  const info = BROADCASTER_INFO[b];
  if (!info) return '';
  if (!info.logo) return `<span class="tv tv-${b}" title="${info.label}">On TV</span>`;
  return `<span class="tv tv-${b}" title="Live on ${info.label}"><img src="${info.logo}" alt="${info.label}" width="${info.w}" height="${info.h}" decoding="async"></span>`;
}

/** "2026 ET14 - Swiss Darts Trophy" -> { name: "Swiss Darts Trophy", tag: "European Tour 14" } */
export function cleanName(raw = '') {
  let name = raw.replace(/^\d{4}(\/\d{2,4})?\s+/, '').trim();
  let tag = null;
  const et = name.match(/^ET(\d+)\s*-\s*(.+)$/);
  if (et) {
    tag = `European Tour ${et[1]}`;
    name = et[2];
  }
  const pl = name.match(/^Premier League Night (\d+)$/i);
  if (pl) {
    tag = `Night ${pl[1]}`;
    name = 'Premier League';
  }
  if (/^Premier League Finals$/i.test(name)) {
    tag = 'Play-offs';
    name = 'Premier League';
  }
  return { name, tag };
}

export const playerName = p => (p ? [p.firstName, p.lastName].filter(Boolean).join(' ') : '');
export const isPlaceholder = p => !p || /to be confirmed|^tbc$|^bye$/i.test(`${p.lastName ?? ''}`) || /^Player \d/.test(p.firstName ?? '');

function slimPlayer(p) {
  if (isPlaceholder(p)) return null;
  return {
    id: String(p.participantID),
    name: playerName(p),
    last: p.lastName || null,
    nick: p.nickname || null,
    country: p.countryCode || null,
    ranking: p.ranking ?? null,
  };
}

/**
 * Lay an announced order of play (src/data/schedules.json: per event, one entry per round) over one raw PDC fixture
 * (its attributes: startDate, startTime) while the feed still shows the round's
 * placeholder day and time. Mutates and returns the fixture; adds scheduleOrder
 * (the match's place in its session) when it used the announced schedule.
 */
export function withSchedule(tournamentId, f) {
  const id = String(f?.fixtureID ?? f?.id ?? '');
  /** @type {Record<string, any[]>} */
  const all = SCHEDULES;
  const s = (all[String(tournamentId)] || []).find(r => r.fixtures?.[id]);
  const at = s?.fixtures[id];
  if (!at) return f;
  const [pd, pt] = s.placeholder;
  if (f.startDate && !(f.startDate === pd && String(f.startTime || '').slice(0, 5) === pt)) return f; // the PDC's own times are in
  f.startDate = at[0];
  f.startTime = `${at[1]}:00`;
  f.scheduleOrder = at[2];
  return f;
}

/**
 * An event's real dates. The PDC's event dates are occasionally wrong (the 2026/27
 * World Championship was listed as 11-30 November; its matches run 11 December to
 * 3 January). When the matches' own dates fall outside the event's, the matches win:
 * the start is the first match day, the end the last (or the stated end, if that is
 * later and still after the first match). Returns [start, end].
 */
export function trueDates(start, end, matchDates = []) {
  const d = matchDates
    .filter(Boolean)
    .map(x => String(x).slice(0, 10))
    .sort();
  if (!d.length || !start || !end) return [start, end];
  const lo = d[0],
    hi = d[d.length - 1];
  if (lo >= start && hi <= end) return [start, end];
  return [lo, end >= lo && end > hi ? end : hi];
}
export const fixtureDates = a => (a?.stages || []).flatMap(s => (s.fixtures || []).map(f => f.startDate));

/** Normalise a tournament detail payload into the shape the Matches page renders. */
export function normaliseTournament(payload) {
  const d = payload?.data;
  const a = d?.attributes;
  if (!a) throw new Error('Tournament payload missing attributes');
  const { name, tag } = cleanName(a.name);
  const stages = (a.stages || [])
    .map(s => ({
      name: s.stage?.name || 'Round',
      round: s.roundNumber,
      sets: (s.numberOfSets || 0) > 1,
      // Match length: best of N sets (legs per set) or best of N legs.
      bestOf: (s.numberOfSets || 0) > 1 ? s.numberOfSets : s.numberOfLegsPerSet || null,
      legsPerSet: s.numberOfLegsPerSet || null,
      twoClear: !!s.twoClearLegsToWin,
      prize: s.compensationValue != null ? Number(s.compensationValue) : null,
      fixtures: (s.fixtures || [])
        .map(f => withSchedule(d.id, f))
        .map(f => {
          const p1 = slimPlayer(f.participant1);
          const p2 = slimPlayer(f.participant2);
          const done = /result|complete|finished/i.test(f.status || '');
          return {
            id: String(f.fixtureID),
            date: f.startDate || null,
            time: f.startTime ? f.startTime.slice(0, 5) : null,
            status: done ? 'result' : /live|progress/i.test(f.status || '') ? 'live' : 'upcoming',
            p1,
            p2,
            s1: f.participant1Score ?? null,
            s2: f.participant2Score ?? null,
            winner: f.winnerParticipantID ? String(f.winnerParticipantID) : null,
            order: f.scheduleOrder ?? null,
          };
        }),
    }))
    .sort((x, y) => y.round - x.round);
  return {
    // The feed can name a winner before the final is played (it did for the 2026
    // Grand Slam), so the champion is the final's winner once it has a result.
    winner: eventWinner(a, stages),
    id: String(d.id),
    name,
    tag,
    fullName: a.name,
    ...(([start, end]) => ({ start, end }))(trueDates(a.startDate, a.endDate, fixtureDates(a))),
    venue: a.venue || null,
    city: a.city || null,
    typeId: a.type?.tournamentTypeID ?? a.tournamentTypeID ?? null,
    broadcaster: broadcasterFor(a),
    logo: a.tournamentLogo || null,
    image: a.tournamentPromoImage || a.tournamentListingImage || null,
    stages,
  };
}

/**
 * A draw published before the PDC feed has fixtures (src/data/draws/<id>.json):
 * { stage, matches: [[seed, name, seed, name], ...] } in bracket order. Players
 * are matched to the rankings by name for their id and country.
 */
export function publishedDraw(published, ranked = []) {
  const key = s =>
    String(s || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const byName = new Map(ranked.map(p => [key(p.name), p]));
  const player = (seed, name) => {
    const r = byName.get(key(name));
    return { id: r ? String(r.id) : null, name, last: name.split(' ').slice(1).join(' ') || name, country: r?.country || null, seed: seed ?? null };
  };
  return { stage: published.stage || 'First round', matches: (published.matches || []).map(([s1, n1, s2, n2]) => [player(s1, n1), player(s2, n2)]) };
}

/**
 * A tournament's champion, trusted only once it's decided: the final's winner when
 * the final has a result; with no final in the data (round-robin or not drawn), the
 * feed's winner once the event's last day has passed.
 * @param {any} a
 * @param {any[] | null} [stages]
 */
export function eventWinner(a, stages = null) {
  const fin = stages ? stages.find(s => /^final$/i.test(s.name))?.fixtures?.[0] : null;
  if (fin) {
    if (fin.status !== 'result' || !fin.winner) return null;
    const p = [fin.p1, fin.p2].find(x => x && x.id === fin.winner);
    return p ? { id: p.id, name: p.name } : null;
  }
  if (!a?.winner || isPlaceholder(a.winner) || !a.endDate || a.endDate >= ukDate()) return null;
  return { id: String(a.winner.participantID), name: playerName(a.winner) };
}

/** Normalise the World Rankings payload. */
export function normaliseRankings(payload) {
  const a = payload?.data?.attributes;
  if (!a?.positions?.length) throw new Error('Rankings payload empty');
  return a.positions.map(p => ({
    pos: p.position,
    id: String(p.participant.participantID),
    name: playerName(p.participant),
    nick: p.participant.nickname || null,
    slug: p.participant.participantSlug,
    country: p.participant.countryCode || null,
    dob: p.participant.dob || null,
    money: Number(p.value) || 0,
  }));
}

export function age(dob, at = new Date()) {
  if (!dob) return null;
  const b = new Date(dob + 'T00:00:00Z');
  let y = at.getUTCFullYear() - b.getUTCFullYear();
  const m = at.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < b.getUTCDate())) y--;
  return y;
}

const SUBDIVISIONS = { 'GB-ENG': 'England', 'GB-SCT': 'Scotland', 'GB-WLS': 'Wales', 'GB-NIR': 'Northern Ireland' };
export function countryName(code) {
  if (!code) return null;
  if (SUBDIVISIONS[code]) return SUBDIVISIONS[code];
  try {
    return new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}
/** Flag image (HTML string). SVG flags from the flag-icons project (MIT), in /public/flags. */
export function flag(code) {
  if (!code) return '';
  const c = code.toLowerCase();
  if (!/^[a-z]{2}(-[a-z]{3})?$/.test(c)) return '';
  return `<img class="flag" src="/flags/${c}.svg" alt="" width="16" height="12" loading="lazy" decoding="async">`;
}
export const keyName = s =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------------------
// Match stats: the fixtures feed's timeline carries each player's averages,
// 180s and checkouts (updated during the match).
// ---------------------------------------------------------------------------
export const fixtureStatsUrl = id => `https://fixtures.darts.web.gc.pdcservices.co.uk/v2/${id}/timeline`;

/** Slim stats from a fixture timeline payload, or null when there are none yet. */
export function slimStats(payload) {
  const m = payload?.data?.attributes?.fixtureMeta;
  const one = d =>
    d && d.threeDartAverage != null
      ? {
          avg: Number(d.threeDartAverage),
          f9: d.first9Average != null ? Number(d.first9Average) : null,
          t80: d.score180 ?? 0,
          co: d.checkoutPercentage != null ? Number(d.checkoutPercentage) : null,
          hi: d.highestCheckout ?? null,
          t40: d.score140plus ?? null,
          t00: d.score100plus ?? null,
          cs: d.checkouts ?? null,
          ca: d.checkoutAttempts ?? null,
        }
      : null;
  const a = one(m?.participant1Data),
    b = one(m?.participant2Data);
  return a || b ? [a, b] : null;
}

/**
 * Total legs from the per-set scores, or null when the feed omits them.
 * @param {any} payload
 * @param {number | null} [expectedSets]
 */
export function timelineLegs(payload, expectedSets = null) {
  const sets = payload?.data?.attributes?.summary?.setScores;
  if (!Array.isArray(sets) || !sets.length || (expectedSets != null && sets.length !== expectedSets)) return null;
  const keys = ['participant1Legs', 'participant2Legs'];
  if (!sets.every(set => keys.every(key => Number.isInteger(set?.[key]) && set[key] >= 0))) return null;
  return keys.map(key => sets.reduce((total, set) => total + set[key], 0));
}

/**
 * The PDC majors: the eight televised ranking majors. Not the Premier League,
 * World Cup, World Series Finals or other TV events (the feed's own category
 * includes those). Names as in the calendar, with or without a year in front.
 */
const MAJORS =
  /^(?:\d{4}(?:\/\d{2})?\s+)?(?:PDC\s+)?(?:World Championship|(?:Winmau\s+)?World Masters|UK Open|World Matchplay|World Grand Prix|European Championship|Grand Slam of Darts|Players Championship Finals)$/i;
export const isMajor = name => MAJORS.test(String(name || '').trim());

/** "First to 10 legs" / "First to 4 sets" for a stage ({ sets, bestOf, twoClear }). */
export function formatLabel(st) {
  if (!st?.bestOf) return '';
  const n = Math.floor(st.bestOf / 2) + 1;
  return `First to ${n} ${st.sets ? 'sets' : 'legs'}${st.twoClear ? (st.sets ? ' (deciding set: two clear legs)' : ' (two clear)') : ''}`;
}

/** Short surname for tight spaces: the feed's last name ("van Gerwen"), else the name after the first word. */
export const surnameOf = p => p?.last || (p?.name || '').split(' ').slice(1).join(' ') || p?.name || '';

/** Short event names for the menu: "Grand Slam of Darts" -> "Grand Slam"; phone = the shortest form. */
/** @type {[RegExp, string | null, string | null][]} */
const SHORT = [
  [/^grand slam/i, 'Grand Slam', 'Grand Slam'],
  [/^players championship finals/i, 'PC Finals', 'PC Finals'],
  [/^world championship/i, 'Worlds', 'Worlds'],
  [/matchplay/i, 'Matchplay', 'Matchplay'],
  [/grand prix/i, 'Grand Prix', 'Grand Prix'],
  [/^european championship/i, 'Euro Champs', 'Euro Champs'],
  [/^premier league/i, 'Premier League', 'Prem League'],
  [/^uk open/i, 'UK Open', 'UK Open'],
  [/^world cup/i, 'World Cup', 'World Cup'],
  [/world series of darts finals/i, 'WS Finals', 'WS Finals'],
  [/world masters$/i, 'World Masters', 'Masters'],
  [/masters$/i, null, 'Masters'],
];
/** @param {string} [name] @returns {{ desk: string, phone: string }} */
export function shortEvent(name = '') {
  for (const [re, desk, phone] of SHORT)
    if (re.test(name)) {
      const d = desk || name.replace(/ Darts Masters$/i, ' Masters');
      return { desk: d, phone: phone || d };
    }
  const desk = name.replace(/ (Darts|of Darts)\b/gi, '').trim();
  return { desk, phone: desk.length > 11 ? desk.split(' ')[0] : desk };
}
