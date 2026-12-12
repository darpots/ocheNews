// Renders the Matches page body from a normalised tournament. Used at build
// time (Astro) and again in the browser when live data arrives, so both
// always produce identical markup.
import { flag, tvBadge, surnameOf, formatLabel, onBreak } from './pdc.mjs';
import { avatarSrc } from './images.mjs';
import { avatarColours, initials, longDate, shortDate, weekday, ukClock, money } from './format.mjs';
import { koRounds, bracketColumns, isRedrawn, drawNotes, projectSlots } from './redraw.mjs';
import { esc } from './html.mjs';

export function avatar(p, _unused, size = 44) {
  const pic = p && avatarSrc(p.name);
  const [c1, c2] = avatarColours(p?.name || '?');
  return `<span class="avatar" style="--size:${size}px;--c1:${c1};--c2:${c2}">${pic ? `<img src="${pic}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async">` : esc(initials(p?.name || '?'))}</span>`;
}

const fmt = (n, d = 2) => (n == null || Number.isNaN(n) ? '–' : Number(n).toFixed(d));

// One player: picture, name, and their score (legs, or sets in set play) in the box on the end.
// proj: who fills an empty slot, from the bracket (see projectSlots).
function side(p, score, won, decided, portraits, align, scored, live, lbl, st, best, proj) {
  if (!p && proj?.player) return side(proj.player, null, false, false, portraits, align, false, false, lbl, null, false);
  if (!p && proj?.either)
    return `<div class="pl ${align} tbc"><span class="avatar" style="--size:44px">?</span><span class="nm"><b>${esc(proj.either.map(surnameOf).join(' or '))}</b><small>${esc(proj.round)} winner</small></span></div>`;
  if (!p) return `<div class="pl ${align} tbc"><span class="avatar" style="--size:44px">?</span><span class="nm"><b>To be decided</b></span></div>`;
  const box = scored ? `<span class="lgs${won ? ' w' : ''}${live ? ' live' : ''}" title="${lbl}"><i>${lbl}</i>${score ?? 0}</span>` : '';
  return `<div class="pl ${align}${won ? ' won' : decided ? ' lost' : ''}">
    ${avatar(p, portraits)}
    <span class="nm" style="--len:${[...(p.name || '')].length}"><b>${esc(p.name)}</b><small>${flag(p.country)}${p.ranking ? ` #${p.ranking}` : ''}${st?.avg != null ? ` · <span class="ma${best ? ' hi' : ''}" title="Three-dart average">${fmt(st.avg)} <i>avg</i></span>` : ''}</small></span>
    ${box}
  </div>`;
}

export function fixtureRow(f, portraits) {
  const decided = f.status === 'result' && !!f.winner;
  const w1 = decided && f.p1 && f.winner === f.p1.id;
  const w2 = decided && f.p2 && f.winner === f.p2.id;
  const scored = f.s1 !== null && f.s2 !== null && (f.status !== 'upcoming' || f.s1 + f.s2 > 0);
  const st = f.stats || null;
  const best = st && st[0] && st[1] ? (st[0].avg > st[1].avg ? 1 : st[1].avg > st[0].avg ? 2 : 0) : 0;
  const live = f.status === 'live';
  const sets = !!(f.fmt?.sets || f.sets);
  // The middle: the state (Result / Live); before a match, its start time.
  // In an announced order of play only the session's first match starts at the session time:
  // the others show their place in it ("Match 2"); the session heading gives the start.
  const mid = scored ? '' : `<span class="vs">${f.order > 1 ? `Match ${f.order}` : f.time ? esc(ukClock(f.time)) : 'vs'}</span>`;
  const group = /^group/i.test(f.stage || '') ? `${esc(f.stage)} · ` : '';
  const setLegs = live && sets && f.liveLegs ? ` · Set ${f.liveSet || 1}, legs ${f.liveLegs[0]}–${f.liveLegs[1]}` : '';
  const state = live
    ? `<span class="live-dot">Live</span>${esc(setLegs)}${onBreak(f.legNow) ? ' · Break' : ''}`
    : `<span class="ft">${group}${f.status === 'result' ? 'Result' : f.order > 1 ? 'Order of play' : f.time ? 'UK' : 'Time TBC'}</span>`;
  const lbl = sets ? 'Sets' : 'Legs';
  return `<li class="fx ${f.status}${live ? ' big' : ''}${st ? ' has-stats' : ''}" data-players="${esc([f.p1?.id, f.p2?.id].filter(Boolean).join(' '))}" data-id="${esc(f.id)}" data-sig="${esc(`${f.s1}-${f.s2}-${f.status}-${st ? st[0]?.avg + '/' + st[1]?.avg : ''}-${(f.proj || []).map(x => x?.player?.id || x?.either?.map(p => p.id).join('/') || '').join(',')}`)}">
    ${side(f.p1, f.s1, w1, decided, portraits, 'l', scored, live, lbl, st?.[0], best === 1, f.proj?.[0])}
    <div class="mid">${mid}<div class="st">${state}</div>${f.status === 'upcoming' && f.p1 && f.p2 ? '<span class="pv">Head to head</span>' : ''}</div>
    ${side(f.p2, f.s2, w2, decided, portraits, 'r', scored, live, lbl, st?.[1], best === 2, f.proj?.[1])}
    ${f.p1 && f.p2 ? `<a class="fx-link" href="/match?id=${esc(f.id)}" aria-label="${esc(`${f.p1.name} v ${f.p2.name}: match centre`)}"></a>` : ''}
  </li>`;
}

/** Days with fixtures, in order, plus the best default day for "now". */
export function matchDays(t, today) {
  const days = [...new Set(t.stages.flatMap(s => s.fixtures.map(f => f.date)).filter(Boolean))].sort();
  let def = days.includes(today) ? today : null;
  if (!def) {
    const played = days.filter(d => d <= today);
    def = played.length ? played[played.length - 1] : days[0];
  }
  return { days, def };
}

/** Afternoon or evening session, from a UK start time. */
const sessionOf = time => (time && time < '17:00' ? 'Afternoon' : 'Evening');

/**
 * Matches with nothing to show yet: neither player known, in a round with no order of play
 * (the PDC parks every match of such a round on one day at one time). Hidden until they fill in.
 */
export function unknownMatches(t) {
  const byRound = new Map();
  for (const st of t.stages) byRound.set(roundLabel(st.name), [...(byRound.get(roundLabel(st.name)) || []), ...st.fixtures]);
  const ids = new Set();
  for (const fs of byRound.values()) {
    if (new Set(fs.map(f => `${f.date}|${f.time || ''}`)).size !== 1) continue;
    for (const f of fs) if (!f.p1 && !f.p2) ids.add(f.id);
  }
  return ids;
}

export function renderDay(t, day, portraits, round = '', slots = projectSlots(t), hide = unknownMatches(t)) {
  // Chronological order of play, in sessions (afternoon / evening, with who's showing it);
  // consecutive matches from the same round share a heading.
  const all = t.stages
    .filter(s => !round || roundLabel(s.name) === round)
    .flatMap(s => s.fixtures.filter(f => f.date === day && !hide.has(f.id)).map(f => ({ ...f, stage: s.name, sets: s.sets, fmt: s, proj: slots.get(f.id) })))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  if (!all.length)
    return `<div class="empty state-empty state-empty--box"><h3>No matches on this day</h3><p>Pick another round above or <a href="/calendar">see the calendar</a>.</p></div>`;
  // Redrawn events: when each round still to be drawn will be ("Drawn after the Last 32").
  const notes = drawNotes(t);
  const blocks = [];
  for (const f of all) {
    const last = blocks[blocks.length - 1];
    const label = /^group/i.test(f.stage) ? 'Group stage' : f.stage;
    const session = f.time ? sessionOf(f.time) : '';
    if (last && last.label === label && last.session === session) last.fixtures.push(f);
    else blocks.push({ label, session, fmt: formatLabel(f.fmt), note: notes.get(f.stage) || '', fixtures: [f] });
  }
  const tv = t.broadcaster ? tvBadge(t.broadcaster) : '';
  let shownSession = '';
  return blocks
    .map((b, i) => {
      const head =
        b.session && b.session !== shownSession
          ? `<p class="session"><b>${b.session}</b>${b.fixtures[0].time ? `<span>· from ${esc(ukClock(b.fixtures[0].time))}</span>` : ''}${tv ? `<span class="s-tv">· ${tv}</span>` : ''}</p>`
          : '';
      shownSession = b.session || shownSession;
      return `${head}
    <section class="stage" style="--d:${i * 70}ms">
      <h3 class="sec-label"><span>${esc(b.label)}</span><small>${b.fixtures.length} match${b.fixtures.length === 1 ? '' : 'es'}${b.fmt ? ` · ${esc(b.fmt)}` : ''}${b.note && b.fixtures.some(f => !f.p1 || !f.p2) ? ` · <span class="draw-note">${esc(b.note)}</span>` : ''}</small></h3>
      <ol class="fixtures">${b.fixtures.map(f => fixtureRow(f, portraits)).join('')}</ol>
    </section>`;
    })
    .join('');
}

/** Bracket columns in twos: each pair feeds one match in the next round, and its box draws the line joining them. */
function pairUp(cells) {
  const out = [];
  for (let i = 0; i < cells.length; i += 2) out.push(`<div class="dr-pair${cells.length - i === 1 ? ' one' : ''}">${cells.slice(i, i + 2).join('')}</div>`);
  return out.join('');
}

/**
 * Knockout draw: one column per round, each round ordered so a match sits beside
 * the two it came from. Events redrawn after every round get plain columns in
 * order of play instead, with no bracket lines (they would join the wrong matches).
 */
export function hasDraw(t) {
  const rounds = koRounds(t);
  return rounds.length >= 2 || (!rounds.length && !!t.draw?.matches?.length);
}

export function renderDraw(t) {
  const ko = koRounds(t);
  if (!ko.length && t.draw?.matches?.length) return renderPublishedDraw(t);
  if (ko.length < 2) return '';
  const redrawn = isRedrawn(t);
  const cols = redrawn
    ? ko.map(s =>
        s.fixtures
          .slice()
          .sort(
            (a, b) =>
              (a.date || '').localeCompare(b.date || '') ||
              (a.time || '99').localeCompare(b.time || '99') ||
              (a.order ?? 0) - (b.order ?? 0) ||
              a.id.localeCompare(b.id),
          ),
      )
    : bracketColumns(ko);
  const slots = projectSlots(t);
  // An empty slot stays blank until its player is known (a feeding match already won shows the winner).
  // Name, flag, then the world ranking (#n), as everywhere on the site.
  const who = p => `<span class="dr-n">${esc(p.name || surnameOf(p))}</span> ${flag(p.country)}${p.ranking ? ` <small>#${esc(p.ranking)}</small>` : ''}`;
  const tbc = pr => (pr?.player ? who(pr.player) : '&nbsp;');
  const side = (p, s, won, done, pr) =>
    `<div class="dr-p${won ? ' w' : done ? ' l' : ''}"${p?.id ? ` data-pid="${esc(p.id)}" data-pname="${esc(p.name)}"` : ''}><span>${p ? who(p) : tbc(pr)}</span><b>${s ?? ''}</b></div>`;
  const cell = f => {
    const done = f.status === 'result';
    const w = done ? f.winner : null;
    const pr = slots.get(f.id);
    // A match only links once both players are known; until then it's a plain box, not an <a> without href.
    const tag = f.p1 && f.p2 ? 'a' : 'div';
    return `<${tag} class="dr-m ${f.status}"${tag === 'a' ? ` href="/match?id=${esc(f.id)}"` : ''}>${side(f.p1, f.status === 'upcoming' && !(f.s1 + f.s2) ? '' : f.s1, w && w === f.p1?.id, done, pr?.[0])}${side(f.p2, f.status === 'upcoming' && !(f.s1 + f.s2) ? '' : f.s2, w && w === f.p2?.id, done, pr?.[1])}</${tag}>`;
  };
  const note = redrawn
    ? '<p class="muted dr-note">This event is redrawn after every round, so each column is that round\'s draw, in order of play, rather than a bracket.</p>'
    : '';
  return `${note}<div class="draw${redrawn ? ' redraw' : ''}" style="--cols:${cols.length}">${cols.map((c, i) => `<div class="dr-col"><h2 class="sec-label">${esc(ko[i].name)}</h2><div class="dr-list">${redrawn ? c.map(cell).join('') : pairUp(c.map(cell))}</div></div>`).join('')}</div>`;
}

/** The published draw (no fixtures in the feed yet): the first round, then blank slots for each later round. */
function renderPublishedDraw(t) {
  const first = t.draw.matches;
  const later = t.stages
    .filter(s => !/^group/i.test(s.name))
    .sort((a, b) => (b.round ?? 0) - (a.round ?? 0))
    .slice(1);
  const side = p =>
    `<div class="dr-p"${p?.id ? ` data-pid="${esc(p.id)}" data-pname="${esc(p.name)}"` : ''}><span>${p ? `<span class="dr-n">${esc(p.name || surnameOf(p))}</span> ${flag(p.country)}${p.ranking ? ` <small>#${esc(p.ranking)}</small>` : p.seed ? ` <small>(${p.seed})</small>` : ''}` : '&nbsp;'}</span><b></b></div>`;
  const cell = m => `<div class="dr-m upcoming">${side(m[0])}${side(m[1])}</div>`;
  const cols = [{ name: t.draw.stage, cells: first.map(cell) }];
  let n = first.length;
  for (const s of later) {
    n = Math.max(1, Math.floor(n / 2));
    cols.push({ name: s.name, cells: Array.from({ length: n }, () => cell([null, null])) });
  }
  return `<p class="muted dr-note">The published draw. Scores and match links appear once the PDC's fixtures are live.</p><div class="draw" style="--cols:${cols.length}">${cols.map(c => `<div class="dr-col"><h2 class="sec-label">${esc(c.name)}</h2><div class="dr-list">${pairUp(c.cells)}</div></div>`).join('')}</div>`;
}

/**
 * Prize money for each finish. The PDC feed gives only the loser's prize per round; the winner's comes from the Order of Merit ledger ({ amount, note }).
 * @param {any} t
 * @param {{ amount: number, note: string } | null} [winner]
 */
export function renderPrize(t, winner = null) {
  const rows = [];
  if (winner?.amount)
    rows.push(
      `<tr class="win"><td>Winner${winner.note ? ` <small class="muted">${esc(winner.note)}</small>` : ''}</td><td class="n">${money(winner.amount)}</td></tr>`,
    );
  const seen = new Set();
  for (const s of t.stages.slice().sort((a, b) => (b.prize || 0) - (a.prize || 0))) {
    const label = /^group/i.test(s.name) ? 'Group stage' : s.name;
    if (!s.prize || seen.has(label)) continue;
    seen.add(label);
    const who = label === 'Final' ? 'Runner-up' : label === 'Group stage' ? 'Out in the group stage' : `Out in the ${label.toLowerCase()}`;
    rows.push(`<tr><td>${esc(who)}</td><td class="n">${money(s.prize)}</td></tr>`);
  }
  return rows.length
    ? `<table class="prize"><thead><tr><th>Finish</th><th class="n">Prize money</th></tr></thead><tbody>${rows.join('')}</tbody></table><p class="muted prize-note">From the PDC's tournament data. Prize money counts towards the PDC Order of Merit.</p>`
    : '';
}

/** A round's name as the schedule shows it: every group is one "Group stage"; "Quarter-finals", "Semi-finals". */
export const roundLabel = name =>
  /^group/i.test(name) ? 'Group stage' : name.replace(/^(quarter|semi)[- ]final$/i, (_, w) => `${w[0].toUpperCase()}${w.slice(1).toLowerCase()}-finals`);

/** The rounds with fixtures, in playing order, each with its dates, plus the round for "now" (from the default day). */
export function matchRounds(t, today) {
  const byKey = new Map();
  for (const st of t.stages) {
    const dated = st.fixtures.filter(f => f.date);
    if (!dated.length) continue;
    const key = roundLabel(st.name);
    const r = byKey.get(key) || { key, round: st.round ?? 0, fixtures: [] };
    r.fixtures.push(...dated);
    byKey.set(key, r);
  }
  const rounds = [...byKey.values()]
    .map(r => {
      const dates = [...new Set(r.fixtures.map(f => f.date))].sort();
      // Not scheduled yet: the PDC parks a whole round on its first day at one time ("From 20 Dec").
      const parked = dates.length === 1 && r.fixtures.length > 4 && new Set(r.fixtures.map(f => f.time || '')).size === 1;
      const a = dates[0],
        z = dates[dates.length - 1];
      const when = parked
        ? `From ${shortDate(a)}`
        : a === z
          ? shortDate(a)
          : a.slice(0, 7) === z.slice(0, 7)
            ? `${Number(a.slice(8))}–${shortDate(z)}`
            : `${shortDate(a)} – ${shortDate(z)}`;
      return { key: r.key, round: r.round, fixtures: r.fixtures, dates, first: dates[0], parked, when, done: r.fixtures.every(f => f.status === 'result') };
    })
    .sort((a, b) => a.first.localeCompare(b.first) || b.round - a.round);
  return { rounds, def: roundFor(rounds, matchDays(t, today).def) };
}

/** The round to show for a day: the first round that day still to finish, else the last one played that day. */
export function roundFor(rounds, day) {
  const on = rounds.filter(r => r.dates.includes(day));
  return (on.find(r => !r.done) || on[on.length - 1] || rounds[0])?.key ?? '';
}

/** The round picker uses the shared single-select chip styles. */
export function renderTabs(rounds, active) {
  const chip = (key, label, when) =>
    `<button type="button" class="day btn btn--sm" data-round="${esc(key)}" aria-pressed="${key === active}"><span>${esc(label)}</span><b>${esc(when)}</b></button>`;
  return (rounds.length > 1 ? chip('all', 'All rounds', 'Every match') : '') + rounds.map(r => chip(r.key, r.key, r.when)).join('');
}

/** Match days for the selected round, or every published round. */
export function renderRound(t, rounds, key, portraits, today = '', expanded = new Set(), focusDay = today) {
  const r = rounds.find(x => x.key === key);
  const fixtures = r ? r.fixtures : t.stages.flatMap(s => s.fixtures);
  const hide = unknownMatches(t);
  const byDate = new Map();
  for (const f of fixtures) {
    if (!hide.has(f.id)) {
      if (!byDate.has(f.date)) byDate.set(f.date, []);
      byDate.get(f.date).push(f);
    }
  }
  if (!byDate.size && r)
    return `<div class="empty state-empty state-empty--box"><h2>${esc(key)}: ${esc(r.when)}</h2><p>Matches appear here once the players are known and the PDC sets the order of play.</p></div>`;
  const dates = [...byDate.keys()].sort();
  const live = today && t.start <= today && today <= t.end;
  // Keep the requested day first and prior results within reach.
  const order = live && byDate.has(focusDay) ? [focusDay, ...dates.filter(d => d < focusDay).reverse(), ...dates.filter(d => d > focusDay)] : dates;
  const slots = projectSlots(t);
  return order
    .map(day => {
      const matches = byDate.get(day);
      const collapsible = live && day < today && day !== focusDay && matches.every(f => f.status === 'result');
      const open = expanded.has(day);
      const body = !collapsible || open ? renderDay(t, day, portraits, r?.key, slots, hide) : '';
      if (!day) return body;
      return `<div class="dayblock" id="day-${esc(day)}">${
        collapsible
          ? `<h2 class="dayhead"><button type="button" class="btn" data-results="${esc(day)}" aria-expanded="${open}" aria-controls="results-${esc(day)}">${weekday(day)} ${shortDate(day)} · ${matches.length} result${matches.length === 1 ? '' : 's'}</button></h2><div id="results-${esc(day)}"${open ? '' : ' hidden'}>${body}</div>`
          : `<h2 class="dayhead sec-label">${esc(longDate(day))}</h2>${body}`
      }</div>`;
    })
    .join('');
}

export function progress(t) {
  const all = t.stages.flatMap(s => s.fixtures);
  const done = all.filter(f => f.status === 'result').length;
  return { done, total: all.length, pct: all.length ? Math.round((done / all.length) * 100) : 0 };
}

/**
 * The live blog: one running story for a day, newest first, session by session.
 * Built from the results and live scores (and the day's news stories), so it
 * writes itself as matches finish. stories: [{ slug, headline, date, label }].
 */
export function renderBlog(t, day, stories = [], live = false) {
  const all = t.stages
    .flatMap(s => s.fixtures.filter(f => f.date === day).map(f => ({ ...f, stage: s.name })))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  if (!all.length)
    return `<div class="empty state-empty state-empty--box"><h2>No updates for this day</h2><p>Pick a day with matches on the Schedule tab to follow the blog.</p></div>`;
  const name = p => esc(p?.name || 'TBC');
  const n2 = v => (v == null ? null : Number(v).toFixed(2));
  const entry = f => {
    const link = f.p1 && f.p2 ? `/match?id=${esc(f.id)}` : null;
    const round = esc(/^group/i.test(f.stage) ? f.stage : f.stage);
    if (f.status === 'live') {
      const legs = f.liveLegs ? ` (legs ${f.liveLegs[0]}–${f.liveLegs[1]} in this set)` : '';
      return `<li class="bl live row-link"><span class="bl-t"><span class="live-dot">Live</span></span><div><p class="bl-h">${round}: ${name(f.p1)} ${f.s1 ?? 0}–${f.s2 ?? 0} ${name(f.p2)}${legs}</p>${link ? `<a class="row-link__target" href="${link}">Follow it in the match centre →</a>` : ''}</div></li>`;
    }
    if (f.status === 'result' && f.winner) {
      const w = f.winner === f.p1?.id ? 0 : 1;
      const [W, L] = w ? [f.p2, f.p1] : [f.p1, f.p2];
      const [sw, sl] = w ? [f.s2, f.s1] : [f.s1, f.s2];
      const st = f.stats || [];
      const [aw, al] = w ? [st[1], st[0]] : [st[0], st[1]];
      const bits = [];
      if (aw?.avg != null && al?.avg != null) bits.push(`${esc(surnameOf(W))} averaged ${n2(aw.avg)} to ${esc(surnameOf(L))}'s ${n2(al.avg)}`);
      const t80 = (aw?.t80 || 0) + (al?.t80 || 0);
      if (t80) bits.push(`${t80} maximum${t80 === 1 ? '' : 's'} between them`);
      const hi = Math.max(aw?.hi || 0, al?.hi || 0);
      if (hi >= 100) bits.push(`best checkout ${hi} from ${esc(surnameOf((aw?.hi || 0) >= (al?.hi || 0) ? W : L))}`);
      const close = Math.abs(sw - sl) === 1;
      return `<li class="bl row-link"><span class="bl-t">${round}</span><div><p class="bl-h"><b>${name(W)}</b> ${close ? 'edges past' : sl === 0 ? 'whitewashes' : 'beats'} ${name(L)} ${sw}–${sl}</p>${bits.length ? `<p>${bits.join('; ')}.</p>` : ''}${link ? `<a class="row-link__target" href="${link}">Leg by leg →</a>` : ''}</div></li>`;
    }
    return '';
  };
  const sessions = [];
  for (const f of all) {
    const s = f.time ? sessionOf(f.time) : 'Matches';
    const last = sessions[sessions.length - 1];
    if (last && last.name === s) last.fixtures.push(f);
    else sessions.push({ name: s, time: f.time, fixtures: [f] });
  }
  // The day's stories, plus the next morning's round-up of it.
  const dayStories = stories.filter(s => s.date.slice(0, 10) === day || (s.label === 'Morning Oche' && s.date.slice(0, 10) === shiftDay(day, 1)));
  const storyHtml = dayStories.length
    ? `<li class="bl story"><span class="bl-t">From the newsdesk</span><div>${dayStories.map(s => `<p class="bl-h"><a href="/news/${esc(s.slug)}"><small>${esc(s.label)}</small> ${esc(s.headline)}</a></p>`).join('')}</div></li>`
    : '';
  const blocks = sessions
    .slice()
    .reverse()
    .map(s => {
      const done = s.fixtures.filter(f => f.status === 'result').length;
      const upNext = s.fixtures.find(f => f.status === 'upcoming' && f.p1 && f.p2);
      const items = s.fixtures.slice().reverse().map(entry).filter(Boolean);
      const next = upNext
        ? `<li class="bl next row-link"><span class="bl-t">Up next</span><div><p class="bl-h">${esc(upNext.stage)}: ${name(upNext.p1)} v ${name(upNext.p2)}</p><a class="row-link__target" href="/match?id=${esc(upNext.id)}">Head to head and form →</a></div></li>`
        : '';
      const status = s.fixtures.some(f => f.status === 'live')
        ? '<span class="live-dot">On now</span>'
        : done === s.fixtures.length
          ? 'Session over'
          : done
            ? `${done} of ${s.fixtures.length} played`
            : 'Not started';
      return `<section class="bl-s"><h2 class="sec-head">${esc(s.name)}${s.time ? ` <small>from ${esc(ukClock(s.time))}</small>` : ''}<span class="bl-st">${status}</span></h2><ol>${next}${items.join('') || '<li class="bl"><span class="bl-t"></span><div><p>Updates appear here as each match finishes.</p></div></li>'}</ol></section>`;
    })
    .join('');
  const intro = live
    ? '<p class="muted bl-intro">One running story of the day, newest first. It updates on its own as each match finishes.</p>'
    : '<p class="muted bl-intro">The story of the day, newest first.</p>';
  return `${intro}${storyHtml ? `<ol class="bl-top">${storyHtml}</ol>` : ''}${blocks}`;
}
const shiftDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
