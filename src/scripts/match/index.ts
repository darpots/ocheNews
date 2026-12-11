// Match centre (/match?id=…): loads the fixture and its timeline from the PDC, fills in
// live scores and legs from PDC's live layer, and redraws only what changed.
import { onBreak, withSchedule, liveScore, liveLegs } from '../../lib/pdc.mjs';
import { liveFor, watchLive, unwatch, isPushing, isLiveNow, pushedLegFor, syncedMatch, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { scoreHtml } from '../../lib/format.mjs';
import { watchWins, watch180, flashWin, heldThrow } from '../../lib/leg-flash.mjs';
import { getDelay, holdingLabel, onDelayTick } from '../../lib/tv-delay.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import { esc, ukDate } from '../../lib/html.mjs';
import type { Fixture, Leg, LiveMatch, PlayerStats } from '../../lib/pdc-types';
import { fullName, surname, wireShare } from './names';
import { header, legData } from './header';
import { compare, legend, runAvg, legTable, wireTip, wireLegs } from './charts';
import { winChanceBox, headToHead, formTape } from './form';
import { demoOn, demoFrame, DEMO_TICK } from './demo';
import { completeTimeline, fixtureUrl, matchFormat, readTimeline, type TimelineDoc } from './timeline';

type LiveStats = NonNullable<LiveMatch['stats']>[number];

let timer: number | undefined;
let holdTimer: number | undefined; // ends the hold on the throw after a 180
// Finished legs from the live data, kept between polls (per match).
const legCache = new Map<string, Map<string, Leg>>();
// While PDC is pushing a match, the fixture and timeline barely change: reused for a short while.
let ftCache: { id: string | null; at: number; f: { data: Fixture } | null; t: TimelineDoc } = { id: null, at: 0, f: null, t: null };

const ensureTimeline = (t: TimelineDoc): NonNullable<TimelineDoc> => (t?.data ? t : { data: { attributes: { legs: [] } } });

let holdKey: string | null = null;
const showHolding = () => {
  const note = document.getElementById('mh-sync');
  if (!note) return;
  const label = holdingLabel(holdKey);
  setText(note, label);
  note.hidden = !label;
};
onDelayTick(showHolding);

async function load() {
  // The demo (preview site only): made-up matches played on a loop, in place of the PDC's data.
  const demo = demoOn() ? demoFrame() : null;
  const id = demo ? demo.id : new URLSearchParams(location.search).get('id');
  const mh = document.getElementById('mh');
  if (!mh) return;
  if (!id) {
    patch(mh, '<div class="loading">No match selected. Open a match from a tournament page.</div>');
    return;
  }
  try {
    const reuse = (isPushing() || getDelay() > 0) && ftCache.id === id && Date.now() - ftCache.at < (isPushing() ? PUSH_TICK : LIVE_TICK);
    const loaded: [{ data: Fixture }, TimelineDoc] = demo
      ? [demo.fd, demo.t]
      : reuse
        ? [structuredClone(ftCache.f!), structuredClone(ftCache.t)]
        : await Promise.all([fetch(fixtureUrl(id), { cache: 'no-store' }).then(r => r.json()), readTimeline(id).catch(() => null)]);
    const fd = loaded[0];
    let t = loaded[1];
    if (!reuse && !demo) ftCache = { id, at: Date.now(), f: structuredClone(fd), t: structuredClone(t) };
    const f = fd.data,
      a = f.attributes;
    // An announced order of play, while the PDC's feed still has a placeholder time.
    const at = withSchedule(a.tournament?.tournamentID ?? a.tournamentID, { fixtureID: a.fixtureID ?? f.id, startDate: a.startDate, startTime: a.startTime });
    a.startDate = at.startDate;
    a.startTime = at.startTime;

    // PDC's live data fills the score and stats until the official feed has them.
    const tid = a.tournament?.tournamentID;
    const recorded: LiveMatch | null = demo ? demo.m : tid ? ((await liveFor(String(tid), [String(id)])).get(String(id)) ?? null) : null;
    // A historical, confirmed result can go straight to the official timeline.
    // Include the previous UK date for matches that ran past midnight.
    const yesterday = ukDate(new Date(Date.now() - 86_400_000));
    const sync = !demo && tid && (a.startDate >= yesterday || !/result/i.test(a.status)) ? await syncedMatch(String(tid), id) : null;
    const m: LiveMatch | null = sync ? (sync.match ?? null) : recorded;
    const { stage, setPlay } = matchFormat(a, t?.data.attributes);
    if (sync?.legs) {
      t = ensureTimeline(t);
      t.data.attributes.legs = sync.legs;
      // The official fixture and timeline can both be ahead of the TV.
      delete t.data.attributes.fixtureMeta;
      delete a.winnerParticipantID;
      const [s1, s2] = m ? liveScore(m, setPlay) : [0, 0];
      Object.assign(a, { participant1Score: s1, participant2Score: s2, status: m?.status === 'live' ? 'Live' : 'Upcoming' });
    }
    if (!demo && m && m.status !== 'upcoming' && !/result/i.test(a.status)) {
      const [s1, s2] = liveScore(m, setPlay);
      Object.assign(a, { participant1Score: s1, participant2Score: s2, status: m.status === 'live' ? 'Live' : 'Result' });
      if (m.status === 'result' && s1 !== s2) a.winnerParticipantID = (s1 > s2 ? a.participant1 : a.participant2)?.participantID;
    }
    const completedSetPlay = !demo && !sync?.legs && setPlay && /result/i.test(a.status);
    const setTotal = (a.participant1Score ?? 0) + (a.participant2Score ?? 0);
    if (completedSetPlay) t = await completeTimeline(id, t, a);
    let liveStats = false;
    if (!demo && m && m.status !== 'upcoming') {
      // Every visit of every leg so far, when the official timeline doesn't have them yet.
      const official = t?.data?.attributes?.legs || [];
      const stale = official.some(l => !(l.visits || []).some(x => x.remaining === 0) && !((l.setNumber ?? 1) === (m.set || 1) && l.legNumber === m.leg));
      const missingSet = completedSetPlay && new Set(official.map(l => l.setNumber)).size < setTotal;
      if (!sync?.legs && (!official.length || stale || missingSet)) {
        if (!legCache.has(id)) legCache.set(id, new Map());
        // With push running, only finished legs are fetched (once); the leg in play comes from push below.
        const lg: Leg[] = await liveLegs(
          String(tid),
          String(id),
          pushedLegFor(id, m.set || 1, m.leg) ? { ...m, leg: m.leg - 1, status: 'result' } : m,
          legCache.get(id),
        ).catch(() => []);
        if (lg.length) {
          t = ensureTimeline(t);
          if (completedSetPlay) {
            const byLeg = new Map(lg.filter(leg => leg.visits.some(v => v.remaining === 0)).map(leg => [`${leg.setNumber}.${leg.legNumber}`, leg]));
            for (const leg of official) {
              const key = `${leg.setNumber}.${leg.legNumber}`;
              if (!byLeg.has(key) || leg.visits.some(v => v.remaining === 0)) byLeg.set(key, leg);
            }
            t.data.attributes.legs = [...byLeg.values()];
          } else t.data.attributes.legs = lg;
        }
      }
      if (m.stats && !t?.data?.attributes?.fixtureMeta?.participant1Data) {
        const side = (x?: LiveStats): PlayerStats | undefined =>
          x && {
            threeDartAverage: x.avg,
            first9Average: null,
            score180: x.t80,
            score140plus: x.t140,
            score100plus: x.t100,
            checkoutPercentage: x.co,
            highestCheckout: x.hi,
          };
        t = ensureTimeline(t);
        t.data.attributes.fixtureMeta = { participant1Data: side(m.stats[0]), participant2Data: side(m.stats[1]) };
        liveStats = true;
      }
    }
    // The leg in play straight from pushed data when it's flowing (every dart, no extra fetch).
    const pushed: Leg | null = !demo && !sync && m?.status === 'live' ? pushedLegFor(id, m.set || 1, m.leg) : null;
    if (pushed) {
      t = ensureTimeline(t);
      const legs = t.data.attributes.legs || (t.data.attributes.legs = []);
      const i = legs.findIndex(l => (l.setNumber ?? 1) === pushed.setNumber && l.legNumber === pushed.legNumber);
      if (i >= 0) legs[i] = pushed;
      else legs.push(pushed);
    }

    const names = [surname(a.participant1), surname(a.participant2)];
    const legs = t?.data ? legData(t.data.attributes) : [];
    // PDC saves the checkout a moment before the match score: count won legs so the
    // score never lags the leg that has just been won (legs format only).
    if (!sync && m?.status === 'live' && !setPlay) {
      const won = [0, 1].map(k => legs.filter(l => l.winner === k).length);
      if (won[0] + won[1] > (a.participant1Score ?? 0) + (a.participant2Score ?? 0)) Object.assign(a, { participant1Score: won[0], participant2Score: won[1] });
    }
    // "Leg · name" flash when a leg or set is won; "Match · name" for the winning leg
    // (also when that leg arrives with the result, so the page saw it live first).
    if (m?.status === 'live' || m?.status === 'result') {
      const fmt = { sets: setPlay, bestOf: setPlay ? stage.numberOfSets : stage.numberOfLegsPerSet, twoClear: stage.twoClearLegsToWin };
      const score = [a.participant1Score ?? 0, a.participant2Score ?? 0];
      watchWins(id, setPlay ? m.legs || [0, 0] : score, setPlay ? m.sets || score : null, names, '#mh .lb-mid > b:not(.lb-legs), #mh .score', {
        fmt,
        over: m.status === 'result',
      });
    }
    document.title = `${fullName(a.participant1)} v ${fullName(a.participant2)} · Oche News`;

    const allLegs = t?.data?.attributes?.legs || [];
    const playing = m?.status === 'live' ? (allLegs.find(l => (l.setNumber ?? 1) === (m.set || 1) && l.legNumber === m.leg) ?? null) : null;
    const prevLeg =
      playing && !playing.visits?.length
        ? sync
          ? allLegs[allLegs.indexOf(playing) - 1]
          : allLegs.find(l => (l.setNumber ?? 1) === (playing.setNumber ?? 1) && l.legNumber === playing.legNumber - 1)
        : null;
    // Nobody has thrown yet in the new leg: players alternate who starts each leg.
    if (playing && playing.throwing == null && !playing.visits.length) {
      const first = prevLeg?.visits?.slice().sort((x, y) => x.order - y.order)[0];
      if (first) playing.throwing = first.isParticipant1 ? 1 : 0;
    }
    if (playing) watch180(id, playing.setNumber ?? 1, playing.legNumber, playing.visits, names, ['#mh .lb-s.s0', '#mh .lb-s.s1']);
    // A 180 sticker on screen: keep the throw on that player, and move it on once the sticker has gone.
    const hold = playing ? heldThrow(id, playing.dartsIn) : null;
    clearTimeout(holdTimer);
    if (hold) holdTimer = window.setTimeout(load, hold.left + 50);
    // No darts for a while since the last leg ended: a break (PDC's data has no flag for it).
    const brk = !!playing && onBreak(playing, prevLeg?.lastAt);

    // Built as one string and patched in, so a live update changes only what moved.
    let html = header(f, m?.status === 'live' ? m : null, playing, brk, hold?.k ?? null, { stage, setPlay });
    // Key numbers under the score: 180s, breaks of throw, best checkout, shortest leg.
    const meta = t?.data?.attributes?.fixtureMeta;
    if (meta?.participant1Data && legs.length) {
      const won = legs.filter(l => l.winner != null).map(l => ({ l, s: l.winner ? l.b : l.a }));
      const best = won.filter(x => x.s.checkout).sort((x, y) => (y.s.checkout ?? 0) - (x.s.checkout ?? 0))[0];
      const fast = won.slice().sort((x, y) => x.s.darts - y.s.darts)[0];
      const kpi = (v: string, label: string, hi = false) => `<div><b class="poster-num${hi ? ' hi' : ''}">${v}</b><span class="lbl">${label}</span></div>`;
      const t80 = [meta.participant1Data.score180 ?? 0, meta.participant2Data?.score180 ?? 0];
      const breaks = [0, 1].map(k => won.filter(x => x.l.winner === k && x.l.starter !== k).length);
      html += `<div class="kpis">${kpi(scoreHtml(t80[0], t80[1]), '180s', t80[0] + t80[1] > 0)}${kpi(scoreHtml(breaks[0], breaks[1]), 'Breaks of throw')}${best ? kpi(String(best.s.checkout), `Best checkout · ${esc(names[best.l.winner!])}`) : ''}${fast ? kpi(String(fast.s.darts), `Shortest leg · ${esc(names[fast.l.winner!])}`) : ''}</div>`;
    }
    const ukNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' }));
    const started = !/result|live|progress/i.test(a.status) && new Date(`${a.startDate}T${(a.startTime || '23:59').slice(0, 5)}:00`) <= ukNow;
    const noLegs = !allLegs.length;
    const isResult = /result/i.test(a.status);
    const isLive = /live|progress/i.test(a.status);
    const incompleteSets = completedSetPlay && (legs.some(l => l.winner == null) || new Set(legs.map(l => l.set)).size < setTotal);
    if (isResult && noLegs)
      html += `<p class="inplay"><b>Result confirmed.</b> ${liveStats ? 'Stats are from PDC live scoring; the' : 'The PDC adds averages and'} leg-by-leg detail follows when the PDC publishes it. This page checks again every two minutes and fills in on its own.</p>`;
    if (!document.getElementById('tp')!.innerHTML) formTape([a.participant1, a.participant2]);
    headToHead(f);
    winChanceBox(f, !isResult);
    if (started && noLegs && !m?.stats && !sync?.holdKey)
      html += `<p class="inplay"><span class="live-dot">On now</span> Scores will show here as soon as the game is in play.</p>`;
    patch(mh, html);
    holdKey = sync?.holdKey ?? null;
    showHolding();

    // Before a match: head to head and form only. Once it starts: tabs, with Match stats first.
    const mb = document.getElementById('mb')!;
    const tabbed = document.getElementById('mtabbed')!,
      tabs = document.getElementById('mtabs')!;
    if (isLive || isResult) {
      if (tabs.hidden) tabs.hidden = false;
      if (!tabbed.dataset.tab) tabbed.dataset.tab = 'stats';
    } else {
      if (!tabs.hidden) tabs.hidden = true;
      delete tabbed.dataset.tab;
    }
    // Visibility is only written when it changes (writing the same value still touches the page).
    const show = (el: HTMLElement, hide: boolean) => {
      if (el.hidden !== hide) el.hidden = hide;
    };
    show(mb, !meta?.participant1Data && noLegs);
    show(document.getElementById('mb-wait')!, !(mb.hidden && (isLive || isResult)));
    mb.querySelectorAll<HTMLElement>('.block:not(:first-child)').forEach(b => show(b, noLegs));
    if (t?.data) {
      patch(document.getElementById('cmp'), compare(t.data.attributes));
      patch(document.getElementById('lg1'), legend(names));
      patch(
        document.getElementById('runavg'),
        runAvg(
          legs.filter(l => l.winner != null),
          names,
        ),
      );
      patch(document.getElementById('lt'), legTable(legs, names, setPlay, stage, [a.participant1Score ?? 0, a.participant2Score ?? 0]));
      wireTip();
      wireLegs();
    }
    clearTimeout(timer);
    if (demo) {
      timer = window.setTimeout(load, DEMO_TICK);
      return;
    }
    // Live: PDC pushes each change (load runs again at once); the timer is only a safety check.
    if ((isLive || holdKey || isLiveNow(id)) && tid) watchLive(String(tid), [String(id)], onPush);
    if (isLive) timer = window.setTimeout(load, isPushing() ? PUSH_TICK : LIVE_TICK);
    else if (!isResult && a.startDate <= new Date().toISOString().slice(0, 10)) timer = window.setTimeout(load, 15_000);
    else if (isResult && (noLegs || incompleteSets)) timer = window.setTimeout(load, 120_000);
  } catch {
    holdKey = null;
    showHolding();
    patch(mh, '<div class="loading">This match could not be loaded. Please try again shortly.</div>');
  }
}

wireShare();
// Match tabs: remembered while the page is open (each poll keeps the choice).
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('#mtabs [data-mt]');
  if (!b) return;
  document.getElementById('mtabbed')!.dataset.tab = b.dataset.mt!;
  document.querySelectorAll('#mtabs [data-mt]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
});
const onPush = () => {
  if (document.getElementById('mh')) {
    clearTimeout(timer);
    load();
  }
};
document.addEventListener('astro:before-swap', () => unwatch(onPush));
document.addEventListener('astro:page-load', () => {
  clearTimeout(timer);
  holdKey = null;
  if (document.getElementById('mh')) load();
});
// Preview the leg-won flash: /match?id=…&demo=leg plays it for each player in turn.
document.addEventListener('astro:page-load', () => {
  if (new URLSearchParams(location.search).get('demo') !== 'leg' || !document.getElementById('mh')) return;
  let n = 0;
  const tick = () => {
    const who = [...document.querySelectorAll('#mh .who a, #mh .who > span')].map(e => (e.textContent || '').trim().split(' ').slice(1).join(' '));
    if (who.length === 2) flashWin(who[n % 2], n === 4 ? 'Match' : n === 3 ? 'Set' : 'Leg', '#mh .lb-mid > b:not(.lb-legs), #mh .score');
    if (++n < 5 && document.getElementById('mh')) setTimeout(tick, 4000);
  };
  setTimeout(tick, 1500);
});
