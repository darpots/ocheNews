// Match centre (/match?id=…): loads the fixture and its timeline from the PDC, fills in
// live scores and legs from PDC's live layer, and redraws only what changed.
import { onBreak, withSchedule, liveScore, liveLeg, liveLegs } from '../../lib/pdc.mjs';
import { liveFor, watchLive, unwatch, isPushing, isLiveNow, pushedLegFor, syncedMatch, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { idlePollDelay } from '../../lib/live-poll.mjs';
import { scoreHtml } from '../../lib/format.mjs';
import { getDelay, holdingLabel, onDelayTick } from '../../lib/tv-delay.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import { esc, ukDate } from '../../lib/html.mjs';
import type { Fixture, Leg, LiveMatch, PlayerStats } from '../../lib/pdc-types';
import { backHref, fullName, surname, wireShare } from './names';
import { header, legData } from './header';
import { compare, legend, updateAverageChart, legTable, wireTip, wireLegs } from './charts';
import { winChanceBox } from './win-chance';
import { completeTimeline, fixtureUrl, matchFormat, readTimeline, type TimelineDoc } from './timeline';
import { emptyHtml, errorHtml, setBusy, skelHtml } from '../site/states';

type LiveStats = NonNullable<LiveMatch['stats']>[number];

let timer: number | undefined;
let retryDelay = 8_000;
let activeLoad: symbol | undefined;
let currentFixture: Fixture | undefined;
let formPlayers = '';
let legFlash: typeof import('../../lib/leg-flash.mjs') | undefined;

let holdTimer: number | undefined; // ends the hold on the throw after a 180
// Finished legs from the live data, kept between polls (per match).
const legCache = new Map<string, Map<string, Leg>>();
// While PDC is pushing a match, the fixture and timeline barely change: reused for a short while.
let ftCache: { id: string | null; at: number; f: { data: Fixture } | null; t: TimelineDoc } = { id: null, at: 0, f: null, t: null };

const ensureTimeline = (t: TimelineDoc): NonNullable<TimelineDoc> => (t?.data ? t : { data: { attributes: { legs: [] } } });

let holdKey: string | null = null;
const showHolding = () => {
  const note = document.getElementById('mh-sync');
  if (document.hidden || !note) return;
  const label = holdingLabel(holdKey);
  setText(note, label);
  note.hidden = !label;
};
onDelayTick(showHolding);

function pause() {
  clearTimeout(timer);
  clearTimeout(holdTimer);
  activeLoad = undefined;
  unwatch(onPush);
}

function refresh() {
  pause();
  ftCache.at = 0;
  void load();
}

async function loadForm() {
  const tabbed = document.getElementById('mtabbed');
  if (document.hidden || tabbed?.dataset.tab !== 'h2h' || !currentFixture) return;
  const { participant1, participant2 } = currentFixture.attributes;
  if (!participant1?.participantID || !participant2?.participantID) return;
  const pair = `${participant1.participantID}:${participant2.participantID}`;
  if (formPlayers === pair) return;
  formPlayers = pair;
  const fixture = currentFixture;
  const { formTape, headToHead } = await import('./form');
  if (!tabbed.isConnected || formPlayers !== pair) return;
  void formTape([participant1, participant2]);
  void headToHead(fixture);
}

async function load() {
  if (document.hidden || activeLoad) return;
  const params = new URLSearchParams(location.search);
  const demoRequested = params.get('demo') === 'match' && !/^(www\.)?ochenews\.com$/.test(location.hostname);
  const fixtureId = params.get('id');
  const mh = document.getElementById('mh');
  if (!mh) return;
  const loadingBody = document.getElementById('match-loading-body')!;
  if (!fixtureId && !demoRequested) {
    setBusy(mh, false);
    loadingBody.hidden = true;
    mh.innerHTML = emptyHtml(
      'No match selected. Open a match from the <a href="/matches">current tournament</a> or <a href="/calendar">see the calendar</a>.',
      {
        stage: true,
      },
    );
    return;
  }
  if (!currentFixture) setBusy(mh, true);
  clearTimeout(timer);
  const run = (activeLoad = Symbol());
  const isCurrent = () => activeLoad === run && !document.hidden && mh.isConnected;
  const staleNote = document.getElementById('match-stale')!;
  try {
    const demoModule = demoRequested ? await import('./demo') : null;
    const demo = demoModule?.demoFrame();
    const id = demo?.id ?? fixtureId!;
    const reuse = (isPushing() || getDelay() > 0) && ftCache.id === id && Date.now() - ftCache.at < (isPushing() ? PUSH_TICK : LIVE_TICK);
    const fixture = demo
      ? Promise.resolve(demo.fd)
      : reuse
        ? Promise.resolve(structuredClone(ftCache.f!))
        : fetch(fixtureUrl(id), { cache: 'no-store' }).then(async response => {
            if (!response.ok) throw new Error(`Fixture request failed (${response.status})`);
            return (await response.json()) as { data: Fixture };
          });
    const completed = fixture.then(
      fd => /result/i.test(fd.data.attributes.status),
      () => false,
    );
    // Attach the rejection handler immediately while the fixture is still in flight.
    const timeline =
      demo || reuse
        ? Promise.resolve({ doc: demo ? demo.t : structuredClone(ftCache.t) })
        : readTimeline(id, undefined, completed).then(
            doc => ({ doc }),
            error => ({ error: error as unknown }),
          );
    const fd = await fixture;
    if (!isCurrent()) return;
    const f = fd.data,
      a = f.attributes;
    const tid = a.tournament?.tournamentID ?? a.tournamentID;
    const at = withSchedule(tid, { fixtureID: a.fixtureID ?? f.id, startDate: a.startDate, startTime: a.startTime });
    a.startDate = at.startDate;
    a.startTime = at.startTime;

    const wasLive = !!legFlash || isLiveNow(id);
    const liveFixture = /live|progress/i.test(a.status);
    const fixtureResult = /result/i.test(a.status);
    const delay = !demo && getDelay() > 0;
    const delayingLive = delay && (liveFixture || wasLive);
    const inLiveWindow = !fixtureResult && idlePollDelay([{ date: a.startDate, time: a.startTime }]) === 0;
    const title = `${fullName(a.participant1)} v ${fullName(a.participant2)}`;
    setText(document.getElementById('match-title'), title);
    document.title = `${title} | Oche News`;
    const back = tid ? backHref(tid, a.startDate) : '/matches';
    const event = (a.tournament?.name || 'Tournament').replace(/^\d{4}\s+/, '');
    patch(document.getElementById('match-back'), `<a href="${esc(back)}">← ${esc(event)}</a>`);

    if (!currentFixture) {
      // The first score comes from the fixture. Preserve TV delay before revealing live scores.
      const initial = delayingLive ? { ...f, attributes: { ...a, status: 'Upcoming' } } : f;
      mh.innerHTML = header(initial);
      setBusy(mh, false);
      currentFixture = initial;
    }

    // The fixture can still say Upcoming after play has started. Check Firestore in the same scoring window as home.
    const live =
      !demo && tid && (liveFixture || inLiveWindow || (wasLive && (delay || !fixtureResult)))
        ? liveFor(String(tid), [id]).then(async matches => ({
            recorded: matches.get(id) ?? null,
            sync: delay ? await syncedMatch(String(tid), id) : null,
          }))
        : Promise.resolve({ recorded: demo?.m ?? null, sync: null });
    const [loadedTimeline, { recorded, sync }] = await Promise.all([timeline, live]);
    if (!isCurrent()) return;
    const m: LiveMatch | null = sync ? (sync.match ?? null) : recorded;
    if ('error' in loadedTimeline && !sync && (!m || m.status === 'upcoming')) throw loadedTimeline.error;
    let t = 'doc' in loadedTimeline ? loadedTimeline.doc : null;
    if (!reuse && !demo && 'doc' in loadedTimeline) ftCache = { id, at: Date.now(), f: structuredClone(fd), t: structuredClone(t) };
    if (demo?.m?.status === 'live' || liveFixture || m?.status === 'live') legFlash ??= await import('../../lib/leg-flash.mjs');
    if (!isCurrent()) return;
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
    if (completedSetPlay) {
      t = await completeTimeline(id, t, a);
      if (!isCurrent()) return;
    }
    let current: Leg | null = !demo && !sync && m?.status === 'live' ? pushedLegFor(id, m.set || 1, m.leg) : null;
    let liveStats = false;
    if (!demo && m && m.status !== 'upcoming') {
      // Every visit of every leg so far, when the official timeline doesn't have them yet.
      const official = t?.data?.attributes?.legs || [];
      const stale = official.some(l => !(l.visits || []).some(x => x.remaining === 0) && !((l.setNumber ?? 1) === (m.set || 1) && l.legNumber === m.leg));
      const missingSet = completedSetPlay && new Set(official.map(l => l.setNumber)).size < setTotal;
      if (!sync?.legs && (!official.length || stale || missingSet)) {
        if (!legCache.has(id)) legCache.set(id, new Map());
        // With push running, only finished legs are fetched (once); the leg in play comes from push below.
        const lg: Leg[] = await liveLegs(String(tid), String(id), current ? { ...m, leg: m.leg - 1, status: 'result' } : m, legCache.get(id)).catch(() => []);
        if (m.status === 'live') current ??= lg.find(l => l.setNumber === (m.set || 1) && l.legNumber === m.leg) ?? null;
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
    // Prefer the live leg to the official timeline, which can lag behind the current visit.
    if (!current && !demo && !sync && m?.status === 'live' && m.leg) current = await liveLeg(String(tid), id, m.set || 1, m.leg).catch(() => null);
    if (current) {
      t = ensureTimeline(t);
      const legs = t.data.attributes.legs || (t.data.attributes.legs = []);
      const i = legs.findIndex(l => (l.setNumber ?? 1) === current.setNumber && l.legNumber === current.legNumber);
      if (i >= 0) legs[i] = current;
      else legs.push(current);
    }

    if (!isCurrent()) return;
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
    const isResult = /result/i.test(a.status);
    if (legFlash && (m?.status === 'live' || m?.status === 'result' || isResult)) {
      const fmt = { sets: setPlay, bestOf: setPlay ? stage.numberOfSets : stage.numberOfLegsPerSet, twoClear: stage.twoClearLegsToWin };
      const score = [a.participant1Score ?? 0, a.participant2Score ?? 0];
      legFlash.watchWins(id, setPlay ? m?.legs || [0, 0] : score, setPlay ? m?.sets || score : null, names, '#mh .lb-mid > b:not(.lb-legs), #mh .score', {
        fmt,
        over: isResult || m?.status === 'result',
      });
    }
    const status = document.getElementById('match-score-status')!;
    const score = `${a.participant1Score ?? 0}:${a.participant2Score ?? 0}`;
    if (status.dataset.score && status.dataset.score !== score) {
      setText(status, `${fullName(a.participant1)} ${a.participant1Score ?? 0}, ${fullName(a.participant2)} ${a.participant2Score ?? 0}`);
    }
    status.dataset.score = score;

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
    if (playing) legFlash?.watch180(id, playing.setNumber ?? 1, playing.legNumber, playing.visits, names, ['#mh .lb-s.s0', '#mh .lb-s.s1']);
    // A 180 sticker on screen: keep the throw on that player, and move it on once the sticker has gone.
    const hold = playing ? legFlash?.heldThrow(id, playing.dartsIn) : null;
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
      const kpi = (v: string, label: string, hi = false, player = '') =>
        `<div><b class="poster-num${hi ? ' hi' : ''}">${v}</b><span class="lbl">${label}${player ? `<span class="kpi-player">${esc(player)}</span>` : ''}</span></div>`;
      const t80 = [meta.participant1Data.score180 ?? 0, meta.participant2Data?.score180 ?? 0];
      const breaks = [0, 1].map(k => won.filter(x => x.l.winner === k && x.l.starter !== k).length);
      html += `<div class="kpis">${kpi(scoreHtml(t80[0], t80[1]), '180s', t80[0] + t80[1] > 0)}${kpi(scoreHtml(breaks[0], breaks[1]), 'Breaks of throw')}${best ? kpi(String(best.s.checkout), 'Best checkout', false, names[best.l.winner!]) : ''}${fast ? kpi(String(fast.s.darts), 'Shortest leg', false, names[fast.l.winner!]) : ''}</div>`;
    }
    const ukNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/London' }));
    const started = !/result|live|progress/i.test(a.status) && new Date(`${a.startDate}T${(a.startTime || '23:59').slice(0, 5)}:00`) <= ukNow;
    const noLegs = !allLegs.length;
    const isLive = /live|progress/i.test(a.status);
    const incompleteSets = completedSetPlay && (legs.some(l => l.winner == null) || new Set(legs.map(l => l.set)).size < setTotal);
    if (isResult && noLegs)
      html += `<p class="inplay"><b>Result confirmed.</b> ${liveStats ? 'Stats are from PDC live scoring. ' : ''}Leg-by-leg detail is not available yet.</p>`;
    winChanceBox(f, !isResult);
    if (started && noLegs && !m?.stats && !sync?.holdKey)
      html += `<p class="inplay"><span class="live-dot">On now</span> Scores appear here once the first leg begins.</p>`;
    patch(mh, html);
    setBusy(mh, false);
    loadingBody.hidden = true;
    staleNote.hidden = true;
    retryDelay = 8_000;
    holdKey = sync?.holdKey ?? null;
    showHolding();

    const mb = document.getElementById('mb')!;
    const tabbed = document.getElementById('mtabbed')!;
    document.getElementById('mtabs')!.hidden = false;
    if (!tabbed.dataset.tab) {
      tabbed.dataset.tab = 'stats';
      document.getElementById('match-panel-stats')!.hidden = false;
    }
    const show = (el: HTMLElement, hide: boolean) => {
      if (el.hidden !== hide) el.hidden = hide;
    };
    show(mb, !meta?.participant1Data && noLegs);
    const wait = document.getElementById('mb-wait')!;
    setText(wait, isResult ? 'Match stats are not available for this match yet.' : 'Match stats appear here after the first leg.');
    show(wait, !mb.hidden);
    mb.querySelectorAll<HTMLElement>('.block:not(:first-child)').forEach(b => show(b, noLegs));
    if (t?.data) {
      patch(document.getElementById('cmp'), compare(t.data.attributes, names));
      patch(document.getElementById('lg1'), legend(names));
      updateAverageChart(
        legs.filter(l => l.winner != null),
        names,
      );
      patch(document.getElementById('lt'), legTable(legs, names, setPlay, stage, [a.participant1Score ?? 0, a.participant2Score ?? 0]));
      wireTip();
      wireLegs();
    }
    currentFixture = f;
    void loadForm();
    if (demoModule) {
      timer = window.setTimeout(load, demoModule.DEMO_TICK);
      return;
    }
    // Live: PDC pushes each change (load runs again at once); the timer is only a safety check.
    if ((isLive || holdKey || isLiveNow(id)) && tid) watchLive(String(tid), [String(id)], onPush);
    if (isLive) timer = window.setTimeout(load, isPushing() ? PUSH_TICK : LIVE_TICK);
    else if (!isResult && a.startDate <= ukDate()) timer = window.setTimeout(load, 15_000);
    else if (isResult && (noLegs || incompleteSets)) timer = window.setTimeout(load, 120_000);
  } catch {
    if (!isCurrent()) return;
    ftCache.at = 0;
    clearTimeout(holdTimer);
    setBusy(mh, false);
    loadingBody.hidden = true;
    if (currentFixture) {
      staleNote.hidden = false;
    } else {
      mh.innerHTML = errorHtml('Could not load this match. Check your connection and try again.', { retryId: 'match-retry', stage: true });
    }
    timer = window.setTimeout(load, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 60_000);
  } finally {
    if (activeLoad === run) activeLoad = undefined;
  }
}

wireShare();
// Match tabs: remembered while the page is open (each poll keeps the choice).
document.addEventListener('click', e => {
  const target = e.target as HTMLElement;
  if (target.closest('#match-retry, #match-stale-retry')) {
    const mh = document.getElementById('mh');
    const loadingBody = document.getElementById('match-loading-body');
    if (mh && !currentFixture) {
      setBusy(mh, true);
      mh.innerHTML = skelHtml('Loading match', 'match');
      if (loadingBody) loadingBody.hidden = false;
    }
    refresh();
    return;
  }
  if (target.closest('[data-match-h2h-retry]')) {
    if (currentFixture) {
      const fixture = currentFixture;
      void import('./form').then(({ headToHead }) => headToHead(fixture));
    }
    return;
  }
  const b = target.closest<HTMLButtonElement>('#mtabs [data-mt]');
  if (!b) return;
  document.getElementById('mtabbed')!.dataset.tab = b.dataset.mt!;
  document.querySelectorAll('#mtabs [data-mt]').forEach(tab => {
    const selected = tab === b;
    tab.setAttribute('aria-selected', String(selected));
    document.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !selected;
  });
  void loadForm();
});
const onPush = () => {
  // While reconnecting, let the retry timer control the request rate.
  if (document.getElementById('match-stale')?.hidden) void load();
};
window.addEventListener('online', refresh);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
  else refresh();
});
document.addEventListener('astro:before-swap', pause);
document.addEventListener('astro:page-load', () => {
  currentFixture = undefined;
  formPlayers = '';
  legFlash = undefined;
  holdKey = null;
  retryDelay = 8_000;
  refresh();
});
// Preview the leg-won flash: /match?id=…&demo=leg plays it for each player in turn.
document.addEventListener('astro:page-load', () => {
  if (new URLSearchParams(location.search).get('demo') !== 'leg' || !document.getElementById('mh')) return;
  let n = 0;
  const tick = async () => {
    const who = [...document.querySelectorAll('#mh .who a, #mh .who > span')].map(e => (e.textContent || '').trim().split(' ').slice(1).join(' '));
    if (!document.hidden && who.length === 2) {
      const { flashWin } = await import('../../lib/leg-flash.mjs');
      flashWin(who[n % 2], n === 4 ? 'Match' : n === 3 ? 'Set' : 'Leg', '#mh .lb-mid > b:not(.lb-legs), #mh .score');
    }
    if (++n < 5 && document.getElementById('mh')) setTimeout(tick, 4000);
  };
  setTimeout(tick, 1500);
});
