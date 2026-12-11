// Match centre header: the result or preview (pictures, names, score) and, while a
// leg is in play, the scoreboard (each player's score left, whose throw it is).
import { flag, formatLabel, visitShown } from '../../lib/pdc.mjs';
import { ukTime, scoreHtml } from '../../lib/format.mjs';
import { startDart, dartPips, lastVisitDarts, cardLeft } from '../../lib/throw-marks.mjs';
import { cutoutImg, avatarSrc, pairPrefer } from '../../lib/images.mjs';
import { esc } from '../../lib/html.mjs';
import type { Fixture, Leg, LiveMatch, Participant, TimelineAttributes, Visit } from '../../lib/pdc-types';
import { matchFormat } from './timeline';
import { backHref, fullName, nameHtml, shareIcon } from './names';

/** One player's side of a finished or running leg. */
export interface LegSide {
  pts: number;
  darts: number;
  won: boolean;
  path: number[];
  checkout: number | null;
  /** Each visit in order: points scored (0 for a bust) and whether it was a bust. */
  visits: { score: number; bust: boolean }[];
}
/** A leg as the charts and table use it. */
export interface LegSummary {
  set: number;
  n: number;
  starter: 0 | 1;
  a: LegSide;
  b: LegSide;
  winner: 0 | 1 | null;
}

const byOrder = (x: Visit, y: Visit) => x.order - y.order;

/** Every leg in the timeline, in order, with each player's points, darts and checkout. */
export function legData(t: TimelineAttributes): LegSummary[] {
  return (t.legs || [])
    .slice()
    .sort((a, b) => (a.setNumber ?? 1) - (b.setNumber ?? 1) || a.legNumber - b.legNumber)
    .map(leg => {
      const v = (leg.visits || []).slice().sort(byOrder);
      const side = (p1: boolean): LegSide => {
        const mine = v.filter(x => x.isParticipant1 === p1);
        const pts = mine.reduce((n, x) => n + (x.isBust ? 0 : x.score || 0), 0);
        const darts = mine.reduce((n, x) => n + (x.numberOfDartsThrown || 0), 0);
        const won = mine.some(x => x.remaining === 0);
        return {
          pts,
          darts,
          won,
          path: [501, ...mine.map(x => x.remaining ?? 0)],
          checkout: won ? (mine[mine.length - 1].score ?? null) : null,
          visits: mine.map(x => ({ score: x.isBust ? 0 : x.score || 0, bust: !!x.isBust })),
        };
      };
      const a = side(true),
        b = side(false);
      return { set: leg.setNumber ?? 1, n: leg.legNumber, starter: v[0]?.isParticipant1 ? 0 : 1, a, b, winner: a.won ? 0 : b.won ? 1 : null };
    });
}

/** The header HTML. `hold`: the player a 180 sticker is holding the throw on. */
export function header(
  f: Fixture,
  live: LiveMatch | null = null,
  leg: Leg | null = null,
  brk = false,
  hold: number | null = null,
  format = matchFormat(f.attributes),
) {
  const a = f.attributes,
    ps: Participant[] = [a.participant1, a.participant2];
  const { stage: ts, setPlay: sets } = format;
  const fmt = formatLabel({ sets, bestOf: sets ? ts.numberOfSets : ts.numberOfLegsPerSet, twoClear: ts.twoClearLegsToWin });
  const status = /result/i.test(a.status) ? 'Result' : /live|progress/i.test(a.status) ? 'Live' : 'Upcoming';
  const pic = (p: Participant) => {
    const cut = cutoutImg(fullName(p), 'cut photo', '(max-width: 760px) 96px, 170px', '', pairPrefer(fullName(ps[0]), fullName(ps[1])), true);
    if (cut) return cut;
    const av = avatarSrc(fullName(p));
    if (av) return `<img class="por photo" src="${av}" alt="" width="112" height="112">`;
    return `<span class="ini">${esc((p?.firstName?.[0] || '') + (p?.lastName?.[0] || ''))}</span>`;
  };
  const who = (p: Participant) => {
    const href = p?.participantSlug ? `/players/${p.participantSlug}` : null;
    return `${href ? `<a href="${href}">${nameHtml(p)}</a>` : `<span>${nameHtml(p)}</span>`}<small>${flag(p?.countryCode)} ${p?.ranking ? `#${p.ranking}` : ''}</small>`;
  };
  const tour = a.tournament;
  const eventName = (tour?.name || 'Tournament').replace(/^\d{4}\s+/, '');
  const back = `<a class="back" href="${backHref(tour?.tournamentID, a.startDate)}">← ${esc(eventName)}</a>`;
  const stage = `${esc(ts.stage?.name || '')}${fmt ? ` · ${esc(fmt)}` : ''}`;

  // In play: a scoreboard. Pictures, each player's score left (the hero number) with the
  // match score small between them, then names. The same order as the homepage tile.
  if (status === 'Live' && leg) {
    const v = (leg.visits || []).slice().sort(byOrder);
    const left = (k: number) => v.filter(x => x.isParticipant1 === (k === 0)).at(-1)?.remaining ?? 501;
    const fin = v.find(x => x.remaining === 0);
    const won = fin ? (fin.isParticipant1 ? 0 : 1) : null;
    const lastV = v.at(-1);
    // After a 180 the throw stays with whoever hit it until the 180 sticker has gone.
    const thr = won != null ? null : (hold ?? leg.throwing ?? (lastV ? (lastV.isParticipant1 ? 1 : 0) : null));
    // A small dart marks who started the leg; the player colour shows whose turn it is, and a dot appears under it for each dart thrown.
    const starter = v.length ? (v[0].isParticipant1 ? 0 : 1) : (leg.throwing ?? null);
    // The visit being thrown (running total) or the player's last visit, on a card that goes after three seconds.
    const card = (k: number) => {
      const x = won != null ? null : visitShown({ ...leg, throwing: thr, holdK: hold }, k);
      if (!x) return '';
      const key = `${ps[k]?.participantID}.${leg.setNumber ?? 1}.${leg.legNumber}.${v.length}.${x.live ? 'r' : 'v'}.${x.n}`;
      if (!cardLeft(`mh${k}`, key, `#mh .lb-s.s${k} .lb-vt`)) return '';
      return `<span class="lb-vt${x.live ? ' live' : ''}" title="${x.live ? 'This visit so far' : 'Last visit'}">${x.n}</span>`;
    };
    // The last visit's dots stay with its card: until the next player's first dart, or the card goes (3s),
    // so they never linger under the wrong player if the feed doesn't count the darts in a visit.
    const big = (k: number) => {
      const c = card(k);
      const after = c && !c.includes('lb-vt live') ? lastVisitDarts(v, k, thr, leg.dartsIn) : 0;
      return `<div class="lb-s s${k}${thr === k ? ' on' : ''}">
        <b class="poster-num">${starter === k ? startDart('lb-dart') : ''}${c}${left(k)}</b>${won == null ? dartPips(thr === k, hold != null ? 3 : leg.dartsIn, 'lb-pips', after) : ''}</div>`;
    };
    const mid = `<div class="lb-mid"><span class="lbl">${sets ? 'Sets' : 'Legs'}</span><b class="poster-num">${scoreHtml(a.participant1Score, a.participant2Score)}</b>${sets && live?.legs ? `<span class="lbl">Legs</span><b class="poster-num lb-legs">${scoreHtml(live.legs[0], live.legs[1])}</b>` : ''}${brk ? '<span class="brk-tag">Break</span>' : ''}</div>`;
    return `
    ${back}
    <p class="stg">${stage} · Leg ${leg.legNumber} · <span class="live-dot">Live</span></p>
    <div class="board${brk ? ' brk' : ''}">
      <div class="pic p0">${pic(ps[0])}</div><div class="pic p1">${pic(ps[1])}</div>
      ${big(0)}${mid}${big(1)}
      <div class="who w0">${who(ps[0])}</div><div class="who w1">${who(ps[1])}</div>
    </div>`;
  }

  const side = (i: number) => {
    const p = ps[i],
      won = a.winnerParticipantID && String(a.winnerParticipantID) === String(p?.participantID);
    return `<div class="side s${i}${won ? ' won' : ''}">
      <div class="pic">${pic(p)}</div>
      <div class="who">${who(p)}</div></div>`;
  };
  // Start: "Thu 19 Nov · 9:15pm GMT" (the feed's times are UK local time).
  const time = ukTime(a.startTime, a.startDate);
  const when = `${new Date(`${a.startDate}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}${time ? ` · ${time}` : ''}`;
  const s1 = a.participant1Score ?? 0,
    s2 = a.participant2Score ?? 0;
  const share = shareIcon(`${fullName(ps[0])} ${s1}–${s2} ${fullName(ps[1])} · ${(tour?.name || '').replace(/^\d{4}\s+/, '')}`, f.id ?? a.fixtureID);
  const state = status === 'Live' ? ' · <span class="live-dot">Live</span>' : ` · ${status === 'Result' ? `Result${share}` : when}`;
  const setLine = sets
    ? `<p class="sc-sub">Sets${status === 'Live' && live?.legs ? ` · Set ${live.set || 1}, legs <b>${scoreHtml(live.legs[0], live.legs[1])}</b>` : ''}</p>`
    : '';
  const score = status === 'Upcoming' ? '<b class="vs">v</b>' : `<div class="sc-n"><b>${s1}</b><span>–</span><b>${s2}</b></div>${setLine}`;
  return `
    ${back}
    <p class="stg">${stage}${state}</p>
    <div class="duel">${side(0)}
      <div class="score${Math.max(s1, s2) >= 10 ? ' wide' : ''}">${score}</div>
      ${side(1)}</div>`;
}
