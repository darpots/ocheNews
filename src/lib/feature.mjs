// The homepage's big match tile. Shared by the build (Astro) and the browser
// (live refresh) so both draw identical markup.
//
// Size order while a match is live: the match score (sets in set play) is the
// biggest thing, each player's score left in the leg comes second, and the
// averages are small and labelled. Set play also shows the legs in the set.
import { flag, formatLabel, surnameOf, onBreak } from './pdc.mjs';
import { ukClock, scoreHtml } from './format.mjs';
import { startDart, dartPips, lastVisitDarts, cardLeft, visitCard } from './throw-marks.mjs';
import { avatarSrc, cutoutImg, pairPrefer } from './images.mjs';
import { esc, posterSurname } from './html.mjs';
import { compareStart, resultWinner } from './schedule.mjs';

const initials = n =>
  n
    .split(/\s+/)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Today's fixtures (normalised), the "on now" match, any others live, the next one and results.
 * @returns {{ now: any, next: any, todays: any[], results: any[], also: any[] }}
 */
export function matchday(t, today, nowHHMM) {
  const all = t.stages
    .flatMap(s => s.fixtures.map(f => ({ ...f, stage: s.name, fmt: { sets: s.sets, bestOf: s.bestOf, twoClear: s.twoClear } })))
    .filter(f => f.p1 && f.p2);
  const todays = all.filter(f => f.date === today).sort(compareStart);
  const pending = todays.filter(f => f.status !== 'result');
  const started = pending.filter(f => f.status === 'live' || (f.time && f.time <= nowHHMM));
  const now = started[started.length - 1] || null;
  // Other boards in play at the same time (Players Championships, World Cup…).
  const also = started.filter(f => f !== now && f.status === 'live');
  const next = pending.find(f => f !== now && !also.includes(f) && !(f.time && f.time <= nowHHMM)) || null;
  const results = all.filter(f => f.status === 'result').sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  return { todays, now, also, next, results };
}

/** Player picture: the cut-out, else their round headshot, else initials. */
function pic(p, side, prefer) {
  const cut = p && cutoutImg(p.name, `ft-cut ${side}`, '(max-width: 640px) 40vw, 300px', p.name, prefer, true);
  if (cut) return cut;
  const av = p && avatarSrc(p.name);
  if (av) return `<span class="ft-round ${side}"><img src="${av}" alt="${esc(p.name)}" width="112" height="112" decoding="async"></span>`;
  return `<span class="ft-ini ${side}" role="img" aria-label="${esc(p?.name || 'To be decided')}"><span>${esc(initials(p?.name || '?'))}</span></span>`;
}

/** The name as first name and surname spans. */
function nameLines(p) {
  const full = p?.name || '',
    last = p?.last && full.endsWith(p.last) ? p.last : full.split(' ').slice(1).join(' ');
  const first = last ? full.slice(0, full.length - last.length).trim() : full;
  return last ? `<span class="nf">${esc(first)}</span> ${posterSurname(last)}` : full && posterSurname(full);
}

/** One player's leg in play: score left (the hero number), who's throwing, their match average under it. */
function legParts(l, k, s) {
  // As soon as a leg is won the new one shows (501 each); the leg flash marks the win.
  const left = l.left[k];
  const throwing = l.throwing === k;
  // A small dart marks who started the leg; the green score shows whose turn it is, and a dot appears under it for each dart thrown.
  const first = (l.visits || []).slice().sort((a, b) => a.order - b.order)[0];
  const starter = first ? (first.isParticipant1 ? 0 : 1) : l.throwing;
  // Under the dot: the visit being thrown (running total) or this player's last visit.
  const x0 = l.held ? null : visitCard(l, k);
  // The card goes after three seconds; the next visit (or dart) brings it back.
  const x =
    x0 && cardLeft(`ft${k}`, `${l.set}.${l.leg}.${(l.visits || []).length}.${x0.live ? 'r' : 'v'}.${x0.n}`, `#feature .ft-big.${k ? 'r' : 'l'} .ft-vt`)
      ? x0
      : null;
  const vt = x ? `<i class="ft-vt${x.live ? ' live' : ''}" title="${x.live ? 'This visit so far' : 'Last visit'}">${x.n}</i>` : '';
  // Big number, and their average under it. (A 180 flashes over it: see leg-flash.mjs.)
  const big = `<div class="ft-big ${k ? 'r' : 'l'}${throwing ? ' on' : ''}">
      <b class="ft-rem poster-num" title="Score left in this leg${throwing ? ' (throwing)' : ''}"><span class="ft-dw">${starter === k ? startDart('ft-dart') : ''}</span><span class="ft-num">${vt}${left}</span></b>
      ${dartPips(throwing, l.holdK === k ? 3 : l.dartsIn, 'ft-pips', x && !x.live ? lastVisitDarts(l.visits, k, l.throwing, l.dartsIn) : 0)}
      <span class="ft-bigav" title="Three-dart average">${s?.avg != null ? `${Number(s.avg).toFixed(2)} <i>avg</i>` : ''}</span>
    </div>`;
  return { big };
}

/** HTML for the feature tile. mode: 'now' | 'next' | 'result'. also: other matches live now. */
/** links: { playerId: '/players/slug' } for players with a profile here; their picture and name link to it. */
/** eventHref: the event page; the event name in the tile's top line links to it. */
export function featureTile(f, mode, eventName, also = [], links = {}, eventHref = '') {
  const href = p => (p?.id && links[p.id]) || null;
  const toProfile = (p, html) => (href(p) ? `<a class="ft-plink" href="${esc(href(p))}" tabindex="-1" aria-hidden="true">${html}</a>` : html);
  const done = f.status === 'result';
  const w1 = done && f.winner === f.p1.id,
    w2 = done && f.winner === f.p2.id;
  const st = f.stats || null;
  const sets = !!f.fmt?.sets;
  const inPlay = mode === 'now' && f.status === 'live';
  const evName = eventHref ? `<a class="ft-ev" href="${esc(eventHref)}">${esc(eventName)}</a>` : esc(eventName);
  const tag =
    mode === 'now'
      ? `<span class="lbl ft-live${inPlay ? ' is-live' : ''}">${inPlay ? 'Live' : 'On now'} · ${evName}</span>`
      : mode === 'next'
        ? `<span class="lbl ft-next">Next up · ${evName}</span>`
        : `<span class="lbl ft-res">Result · ${evName}</span>`;
  const legs = f.liveLegs;
  const setLine = sets && inPlay && legs ? `<div class="ft-set">Set ${f.liveSet || 1} · legs <b>${scoreHtml(legs[0], legs[1])}</b></div>` : '';
  const playing = inPlay && f.legNow;
  const parts = playing ? [legParts(f.legNow, 0, st?.[0]), legParts(f.legNow, 1, st?.[1])] : null;
  // In play the score left is the hero; the match score sits small in the middle, labelled.
  // No darts for a while at the start of a leg: the players are on a break.
  const brk = playing && onBreak(f.legNow);
  const playCentre = playing
    ? `<span class="lbl ft-legs-l">${sets ? 'Sets' : 'Legs'}</span><div class="ft-legs poster-num">${scoreHtml(f.s1, f.s2)}</div>${sets && legs ? `<span class="lbl ft-legs-l">Legs</span><b class="poster-num ft-legs-n">${scoreHtml(legs[0], legs[1])}</b>` : ''}${brk ? '<span class="brk-tag">Break</span>' : ''}`
    : '';
  const centre = playing
    ? playCentre
    : done || inPlay || (f.s1 ?? 0) + (f.s2 ?? 0) > 0
      ? `<div class="ft-score poster-num${Math.max(f.s1 ?? 0, f.s2 ?? 0) >= 10 ? ' wide' : ''}">${f.s1 ?? 0}<span>–</span>${f.s2 ?? 0}</div>${setLine}${inPlay ? (sets ? '<div class="lbl ft-sub">Sets</div>' : '') : `<div class="lbl ft-sub">${mode === 'now' ? 'Latest score' : `Final${sets ? ' · sets' : ''}`}</div>`}`
      : mode === 'next'
        ? `<div class="ft-time poster-num">${esc(ukClock(f.time) || 'TBC')}</div><div class="lbl ft-sub">UK start time</div>`
        : '<div class="ft-score ft-vs poster-num">v</div><div class="lbl ft-sub">Waiting for the first dart</div>';
  // Name, flag and ranking sit over the bottom of the player's picture; a result's average goes under it.
  const side = (p, won, s, k) => `<div class="ft-who ${k ? 'r' : 'l'}${won ? ' won' : ''}">
      <div class="ft-id"><b>${href(p) ? `<a href="${esc(href(p))}">${nameLines(p)}</a>` : nameLines(p)}</b><small>${flag(p.country)} ${p.ranking ? `#${p.ranking}` : ''}</small></div>
    </div>${playing || s?.avg == null ? '' : `<div class="ft-avgcell ${k ? 'r' : 'l'}"><div class="ft-avg" title="Three-dart average"><i>Average</i>${Number(s.avg).toFixed(2)}</div></div>`}`;
  const fmt = formatLabel(f.fmt);
  // Phones get the short form ("First to 3 sets"); the deciding-set rule stays on wider screens.
  const fmtShort = fmt.replace(/\s*\(.*\)$/, '');
  const others = also.length
    ? `<div class="ft-also"><span class="lbl">Also live</span>${also.map(o => `<a href="/match?id=${esc(o.id)}">${esc(surnameOf(o.p1))} <b>${scoreHtml(o.s1, o.s2)}</b> ${esc(surnameOf(o.p2))}</a>`).join('')}</div>`
    : '';
  const fmtHtml = fmt ? ` · <span class="fl-long">${esc(fmt)}</span>${fmtShort !== fmt ? `<span class="fl-short">${esc(fmtShort)}</span>` : ''}` : '';
  // The page's main heading is the site's, constant whatever is on; the featured match is the
  // section heading under it (visually it's the names under the pictures).
  return `<h1 class="sr-only">Oche News: PDC darts scores, schedule and news</h1><h2 class="sr-only">${esc(`${f.p1.name} v ${f.p2.name}`)}</h2>
    <div class="ft-top">${tag}<span class="lbl ft-stage">${esc(f.stage || '')}${fmtHtml}${inPlay && f.legNow ? ` · Leg ${f.legNow.leg}` : ''}</span></div>
    <div class="ft-stage-row${playing ? ' play' : ''}${brk ? ' brk' : ''}">
      <div class="ft-p l">${toProfile(f.p1, pic(f.p1, 'l', pairPrefer(f.p1?.name, f.p2?.name)))}</div>
      <div class="ft-mid"><p class="ft-hold" aria-live="polite" hidden></p>${centre}</div>
      <div class="ft-p r">${toProfile(f.p2, pic(f.p2, 'r', pairPrefer(f.p1?.name, f.p2?.name)))}</div>
      ${playing && parts ? parts[0].big + parts[1].big : ''}
      ${side(f.p1, w1, st?.[0], 0)}${side(f.p2, w2, st?.[1], 1)}
    </div><a class="ft-link" href="/match?id=${esc(f.id)}" aria-label="Match centre: ${esc(`${f.p1.name} v ${f.p2.name}`)}">Match centre</a>${others}`;
}

/** The tale of the tape's rows (inside its role="table"): surnames, then [p1, label, p2] per stat. */
export function tapeInner(f, rows) {
  const row = (x, l, y, c = 'cell') =>
    `<div class="tape__row" role="row"><b role="${c}">${esc(x)}</b><span role="${c === 'cell' ? 'rowheader' : 'columnheader'}">${l}</span><b role="${c}">${esc(y)}</b></div>`;
  return (
    row(surnameOf(f.p1), '<span class="visually-hidden">Statistic</span>', surnameOf(f.p2), 'columnheader') +
    rows.map(([x, l, y]) => row(x, esc(l), y)).join('')
  );
}

/**
 * One order-of-play row (two-line scoreboard): time (or Live) in the left column, then two
 * player lines (full name, flag, ranking, and score at the far right edge when live or finished).
 * lead: the match the big tile is showing.
 */
export function oopRow(f, lead = false) {
  const live = f.status === 'live';
  const done = f.status === 'result';
  const winner = resultWinner(f);
  const scored = live || (done && f.s1 != null && f.s2 != null);
  const line = (x, won, sc) => {
    const score = scored ? `<span class="oop__sc poster-num">${esc(String(sc ?? 0))}</span>` : '';
    return `<span class="oop__p${winner ? (won ? ' w' : ' l') : ''}"><span class="oop__n">${esc(x?.name || '')}</span>${flag(x?.country)}<span class="oop__rk num">${x?.ranking ? `#${x.ranking}` : 'Q'}</span>${score}</span>`;
  };
  const clock = f.time ? ukClock(f.time, true) : null;
  const when = live
    ? '<span class="oop__live">Live</span>'
    : `<time class="num" datetime="${esc(f.time || '')}">${clock ? esc(clock.toUpperCase()) : 'TBC'}</time>`;
  const cls = ['row-link', live && 'is-live', done && 'is-done', lead && 'is-lead'].filter(Boolean).join(' ');
  return `<li class="${cls}" data-id="${esc(f.id)}">${when}<a class="oop__pair row-link__target" href="/match?id=${esc(f.id)}" data-players="${esc(`${f.p1.id} ${f.p2.id}`)}">${line(f.p1, winner === f.p1.id, f.s1)}${line(f.p2, winner === f.p2.id, f.s2)}</a></li>`;
}

const isEvening = f => {
  if (!f.time) return false;
  const h = Number(String(f.time).split(':')[0]);
  return Number.isFinite(h) && h >= 17;
};

/** Order-of-play rows, grouped into Afternoon and Evening at 17:00 UK when both sessions have matches. */
export function oopList(fixtures, leadId = '') {
  const lead = leadId ? String(leadId) : '';
  const afternoon = [];
  const evening = [];
  for (const f of fixtures) (isEvening(f) ? evening : afternoon).push(f);
  if (afternoon.length && evening.length) {
    return [
      '<li class="oop__grp">Afternoon</li>',
      ...afternoon.map(f => oopRow(f, lead !== '' && String(f.id) === lead)),
      '<li class="oop__grp">Evening</li>',
      ...evening.map(f => oopRow(f, lead !== '' && String(f.id) === lead)),
    ].join('');
  }
  return fixtures.map(f => oopRow(f, lead !== '' && String(f.id) === lead)).join('');
}
