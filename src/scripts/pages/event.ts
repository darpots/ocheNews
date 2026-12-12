// Browser script for /tournament/[id] (moved out of the page so it can be checked and tested on its own).
import { normaliseTournament, fixtureStatsUrl, slimStats, applyLive, onBreak } from '../../lib/pdc.mjs';
import { patch, patchElement, setText } from '../../lib/morph.mjs';
import { fetchTournament, liveFor, liveDown, isLiveNow, watchLive, unwatch, isPushing, currentLeg, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { fetchLive, pollLive } from '../../lib/live-poll.mjs';
import {
  matchDays,
  matchRounds,
  unknownMatches,
  roundFor,
  renderRound,
  renderDay,
  renderTabs,
  progress,
  fixtureRow,
  renderDraw,
  renderBlog,
} from '../../lib/render-matches.mjs';
import { markFollowed } from '../../lib/follow.mjs';
import { ukDate } from '../../lib/html.mjs';
import { emptyHtml, errorHtml, setBusy, skelHtml } from '../site/states';

let stopPolling: (() => void) | undefined;
function init() {
  stopPolling?.();
  const board = document.getElementById('board');
  if (!board) return;
  const { t: initial, portraits, blogNews } = JSON.parse(document.getElementById('t-data')!.textContent!);
  const isComplete = initial.stages.length > 0 && initial.stages.every((s: any) => s.fixtures.every((f: any) => f.status === 'result'));
  let t = initial;
  // Averages and 180s come from each match's timeline; finished matches are fetched once.
  const statsCache = new Map<string, any>(
    initial.stages
      .flatMap((s: any) => s.fixtures)
      .filter((f: any) => f.stats)
      .map((f: any) => [f.id, f.stats]),
  );
  const merge = () =>
    t.stages.forEach((s: any) =>
      s.fixtures.forEach((f: any) => {
        if (statsCache.has(f.id)) f.stats = statsCache.get(f.id);
      }),
    );
  let loading = false;
  // Official stats are retried at most every two minutes per match until they appear.
  const triedAt = new Map<string, number>();
  async function loadStats() {
    if (loading || document.hidden || !navigator.onLine) return;
    loading = true;
    try {
      const shown = new Set([...board!.querySelectorAll<HTMLElement>('.fx')].map(li => li.dataset.id));
      const want = t.stages
        .flatMap((s: any) => s.fixtures.map((f: any) => ({ f, stage: s.name, sets: s.sets })))
        // Official stats are fetched once per finished match; live matches use the live data instead.
        .filter(
          ({ f }: any) =>
            shown.has(f.id) &&
            f.status !== 'upcoming' &&
            !statsCache.has(f.id) &&
            !(f.status === 'live' && f.statsLive) &&
            Date.now() - (triedAt.get(f.id) || 0) > 120_000,
        );
      let i = 0;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          while (!document.hidden && i < want.length) {
            const { f, stage, sets } = want[i++];
            triedAt.set(f.id, Date.now());
            try {
              const res = await fetchLive(fixtureStatsUrl(f.id), { cache: 'no-store' });
              const st = res.ok ? slimStats(await res.json()) : null;
              if (!st) continue;
              f.statsLive = false;
              statsCache.set(f.id, st);
              f.stats = st;
              const li = board!.querySelector<HTMLElement>(`.fx[data-id="${f.id}"]`);
              if (li) patchElement(li, fixtureRow({ ...f, stage, sets }, portraits)).classList.add('stats-in');
            } catch {
              /* stats are optional */
            }
          }
        }),
      );
      // No official stats yet: use the live figures until they arrive.
      const gaps = want.slice(0, i).filter(({ f }: any) => !f.stats);
      if (gaps.length) {
        const lv = await liveFor(
          t.id,
          gaps.map(({ f }: any) => f.id),
        );
        for (const { f, stage, sets } of gaps) {
          const m = lv.get(String(f.id));
          if (!m?.stats) continue;
          f.stats = m.stats;
          f.statsLive = true;
          const li = board!.querySelector<HTMLElement>(`.fx[data-id="${f.id}"]`);
          if (li) patchElement(li, fixtureRow({ ...f, stage, sets }, portraits)).classList.add('stats-in');
        }
      }
    } finally {
      loading = false;
    }
  }
  const today = ukDate();
  const plan = matchDays(t, today);
  let days = plan.days;
  const def = plan.def;
  let { rounds, def: defRound } = matchRounds(t, today);
  // The round in the address (?round=, set as rounds are picked) wins; a day (?day=, from the
  // home page and the match page's back link) opens the round played that day.
  const q = new URLSearchParams(location.search);
  const askedRound = q.get('round'),
    askedDay = q.get('day');
  // Back from a match: the round they had open, if that round was played on the match's day.
  const lastRoundOn = (d: string) => {
    try {
      const r = sessionStorage.getItem(`oche-day:${t.id}`);
      return rounds.find(x => x.key === r && x.dates.includes(d))?.key || '';
    } catch {
      return '';
    }
  };
  let current =
    askedRound === 'all' && rounds.length > 1
      ? 'all'
      : askedRound && rounds.some(r => r.key === askedRound)
        ? askedRound
        : askedDay && days.includes(askedDay)
          ? lastRoundOn(askedDay) || roundFor(rounds, askedDay)
          : defRound;
  // The day the blog follows: today's in the picked round, else its latest day so far.
  const blogDay = () => {
    const r = rounds.find(x => x.key === current);
    if (!r) return def;
    return r.dates.includes(today) ? today : r.dates.filter(d => d <= today).pop() || r.dates[0];
  };
  const remember = () => {
    const u = new URL(location.href);
    u.searchParams.delete('day');
    if (current === defRound) u.searchParams.delete('round');
    else u.searchParams.set('round', current);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    try {
      sessionStorage.setItem(`oche-day:${t.id}`, current);
    } catch {
      /* storage blocked */
    }
  };
  remember();
  const live = t.start <= today && t.end >= today;
  const boardError = document.getElementById('board-error');
  document.getElementById('phase')!.textContent = live ? 'Tournament in progress' : t.end < today ? 'Completed' : 'Coming up';
  const empty = () =>
    t.draw?.matches?.length
      ? emptyHtml('The order of play appears once the PDC publishes it. <a href="#draw" data-show-draw>See the full draw</a>.', {
          heading: 'The draw is out',
          box: true,
        })
      : t.start > today
        ? emptyHtml('The full schedule appears once the PDC publishes the draw. <a href="/calendar">See the calendar</a> for other events.', {
            heading: 'The draw is not out yet',
            box: true,
          })
        : emptyHtml('The PDC has not published fixtures for this event. <a href="/calendar">See the calendar</a> for upcoming events.', {
            heading: 'No matches published',
            box: true,
          });
  const clearBoardError = () => {
    if (!boardError) return;
    boardError.hidden = true;
    boardError.innerHTML = '';
  };
  const showBoardError = () => {
    setBusy(board, false);
    if (!days.length) {
      patch(document.getElementById('days'), '');
      board.innerHTML = errorHtml('Could not load the schedule. Check your connection and try again.', { retryAttr: 'data-event-retry' });
      return;
    }
    if (boardError) {
      boardError.innerHTML = errorHtml('Could not update live scores. Check your connection and try again.', {
        retryAttr: 'data-event-retry',
        inline: true,
      });
      boardError.hidden = false;
    }
  };

  const paint = (animate = false) => {
    setBusy(board, false);
    if (!days.length) {
      patch(document.getElementById('days'), '');
      patch(board, empty());
      return;
    }
    const before = new Map([...board.querySelectorAll<HTMLElement>('.fx')].map(li => [li.dataset.id, li.dataset.sig]));
    // Patched, not rewritten: a live update changes only the rows whose score moved,
    // so the rest of the board (photos, fade-ins, the day strip) doesn't redraw or flicker.
    patch(
      document.getElementById('days'),
      (rounds.length > 1
        ? `<button class="day all${current === 'all' ? ' on' : ''}" data-round="all" aria-pressed="${current === 'all'}"><span>All rounds</span><b>Every match</b></button>`
        : '') + renderTabs(rounds, current),
    );
    patch(
      board,
      current === 'all'
        ? days
            .filter(d => {
              const hide = unknownMatches(t);
              return t.stages.some((s: any) => s.fixtures.some((f: any) => f.date === d && !hide.has(f.id)));
            })
            .map(
              d =>
                `<div class="dayblock"><h2 class="dayhead">${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>${renderDay(t, d, portraits)}</div>`,
            )
            .join('')
        : renderRound(t, rounds, current, portraits),
    );
    board.querySelectorAll<HTMLElement>('.stage:not(.in)').forEach(s => requestAnimationFrame(() => s.classList.add('in')));
    markFollowed(board);
    // Flash only the rows that changed (restarting the animation on a row that stayed).
    if (animate)
      board.querySelectorAll<HTMLElement>('.fx').forEach(li => {
        if (before.has(li.dataset.id) && before.get(li.dataset.id) !== li.dataset.sig) {
          li.classList.remove('flash');
          void li.offsetWidth;
          li.classList.add('flash');
        }
      });
    // The blog follows the day picked on the schedule (the latest day when showing every day).
    patch(document.getElementById('tblog'), renderBlog(t, current === 'all' ? def : blogDay(), blogNews || [], live));
    const draw = renderDraw(t);
    if (draw) {
      patch(document.getElementById('tdrawin'), draw);
      followPath();
      (document.querySelector('.vt[data-view="draw"]') as HTMLElement).hidden = false;
    }
    const p = progress(t);
    const prog = document.getElementById('prog')!,
      fill = document.getElementById('pfill')!;
    if (prog.hidden !== !p.total) prog.hidden = !p.total;
    if (fill.style.width !== p.pct + '%') fill.style.width = p.pct + '%';
    setText(document.getElementById('pdone'), String(p.done));
    setText(document.getElementById('ptotal'), String(p.total));
    // Centre the selected day within the day strip only. (scrollIntoView also scrolled
    // the whole page back up to the strip on every live update.)
    const strip = document.getElementById('days'),
      on = strip?.querySelector<HTMLElement>('.on');
    if (strip && on && !animate)
      strip.scrollTo({
        left: strip.scrollLeft + on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2,
      });
    loadStats();
  };
  // Follow a player through the draw: their matches stay lit, the rest fade back.
  const pick = document.getElementById('drfollow') as HTMLSelectElement | null;
  const clear = document.getElementById('drclear') as HTMLButtonElement | null;
  let following = '';
  try {
    following = sessionStorage.getItem(`oche-path:${t.id}`) || '';
  } catch {
    /* storage blocked */
  }
  function followPath(scroll = false) {
    const box = document.getElementById('tdrawin');
    const draw = box?.querySelector<HTMLElement>('.draw');
    if (!box || !draw || !pick) return;
    // The list of players, alphabetical by first name, rebuilt only when the draw gains names.
    const names = new Map<string, string>();
    box.querySelectorAll<HTMLElement>('.dr-p[data-pid]').forEach(el => names.set(el.dataset.pid!, el.dataset.pname!));
    if (pick.options.length - 1 !== names.size) {
      pick.innerHTML =
        '<option value="">Pick a player</option>' +
        [...names]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([id, n]) => `<option value="${id}">${n.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)}</option>`)
          .join('');
    }
    const bar = pick.closest<HTMLElement>('.dr-follow')!;
    if (bar.hidden !== !names.size) bar.hidden = !names.size;
    if (following && !names.has(following)) following = '';
    pick.value = following;
    if (clear) clear.hidden = !following;
    draw.classList.toggle('following', !!following);
    let furthest: HTMLElement | null = null;
    draw.querySelectorAll<HTMLElement>('.dr-m').forEach(m => {
      const mine = !!following && !!m.querySelector(`.dr-p[data-pid="${following}"]`);
      m.classList.toggle('path', mine);
      m.querySelectorAll<HTMLElement>('.dr-p').forEach(p => p.classList.toggle('me', mine && p.dataset.pid === following));
      if (mine) furthest = m;
    });
    // Bring their latest match into view (down the page and across the draw).
    if (scroll && furthest) (furthest as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  }
  const setFollow = (id: string) => {
    following = id;
    try {
      if (id) sessionStorage.setItem(`oche-path:${t.id}`, id);
      else sessionStorage.removeItem(`oche-path:${t.id}`);
    } catch {
      /* storage blocked */
    }
    followPath(true);
  };
  pick?.addEventListener('change', () => setFollow(pick.value));
  clear?.addEventListener('click', () => setFollow(''));
  document.getElementById('days')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-round]');
    if (!b) return;
    current = b.dataset.round!;
    remember();
    const willFetch = live || (!document.hidden && (t.end >= today || !isComplete));
    if (days.length || !willFetch) paint();
    else setBusy(board, true);
  });
  const willFetch = live || (!document.hidden && (t.end >= today || !isComplete));
  if (days.length || !willFetch) paint();
  else setBusy(board, true);

  // Live refresh straight from the PDC feed while the event is on.
  const refresh = async () => {
    const fresh = normaliseTournament(await fetchTournament(t.id));
    // Keep the published draw until the feed has fixtures of its own.
    if (!fresh.stages.some((s: any) => s.fixtures.length) && t.draw) (fresh as typeof fresh & { draw?: unknown }).draw = t.draw;
    t = fresh;
    merge();
    liveSig = '';
  };
  const repaintSchedule = () => {
    ({ days } = matchDays(t, today));
    ({ rounds, def: defRound } = matchRounds(t, today));
    if (current !== 'all' && !rounds.some(r => r.key === current)) current = defRound;
    paint(true);
  };
  // Live scores and averages from PDC's live data every few seconds.
  let liveSig = '';
  const liveIds = () =>
    t.stages
      .flatMap((s: any) => s.fixtures)
      .filter((f: any) => (f.date === today && f.status !== 'result') || (f.date === today && !f.stats) || f.statsLive)
      .map((f: any) => f.id);
  const liveTick = async (redraw = true) => {
    if (document.hidden) return;
    const ids = liveIds();
    if (!ids.length) return;
    const lv = await liveFor(t.id, ids);
    // Matches under way: have PDC push every change to us.
    const inPlay = ids.filter(isLiveNow);
    if (live && inPlay.length) void watchLive(t.id, inPlay, onPush);
    // The leg in play for each live match: what each player needs.
    const legs = new Map<string, any>();
    await Promise.all(
      [...lv.values()]
        .filter((m: any) => m.status === 'live')
        .map(async (m: any) => {
          legs.set(String(m.id), await currentLeg(t.id, m).catch(() => null));
        }),
    );
    const sig = JSON.stringify(
      [...lv.values()].map((m: any) => [
        m.id,
        m.status,
        m.legs,
        m.sets,
        m.stats?.map((x: any) => x?.avg),
        legs.get(String(m.id))?.left,
        legs.get(String(m.id))?.throwing,
        onBreak(legs.get(String(m.id))),
      ]),
    );
    if (sig === liveSig) return !liveDown(lv);
    liveSig = sig;
    applyLive(t, lv);
    t.stages.forEach((s: any) =>
      s.fixtures.forEach((f: any) => {
        f.legNow = f.status === 'live' ? legs.get(String(f.id)) || null : null;
      }),
    );
    if (redraw) paint(true);
    return !liveDown(lv);
  };
  const onPush = () => poll?.refresh();
  // Schedule / News tabs (#news opens the news tab).
  const tabs = document.querySelectorAll<HTMLButtonElement>('.vt');
  const show = (v: string) => {
    tabs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    for (const k of ['schedule', 'blog', 'draw', 'prize', 'news']) document.getElementById(`t${k}`)!.hidden = v !== k;
  };
  tabs.forEach(b =>
    b.addEventListener('click', () => {
      show(b.dataset.view!);
      history.replaceState(history.state, '', location.pathname + location.search + (b.dataset.view === 'schedule' ? '' : `#${b.dataset.view}`));
    }),
  );
  if (['#news', '#draw', '#prize', '#blog'].includes(location.hash)) show(location.hash.slice(1));
  board.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-show-draw]')) {
      e.preventDefault();
      show('draw');
      history.replaceState(history.state, '', location.pathname + location.search + '#draw');
    }
  });
  document.querySelector('[data-open-news]')?.addEventListener('click', e => {
    e.preventDefault();
    show('news');
    history.replaceState(history.state, '', location.pathname + location.search + '#news');
    document.querySelector('.viewtabs')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const scheduleSection = document.getElementById('tschedule');
  const retryFetch = () => {
    clearBoardError();
    if (!days.length) {
      setBusy(board, true);
      board.innerHTML = skelHtml('Loading schedule', 'cards', 3);
    }
    void refresh()
      .then(async () => {
        await liveTick(false);
        repaintSchedule();
        clearBoardError();
      })
      .catch(() => {
        showBoardError();
      });
  };
  scheduleSection?.addEventListener('click', e => {
    if ((e.target as HTMLElement).closest('[data-event-retry]')) {
      retryFetch();
    }
  });

  let scheduleAt = 0;
  let poll: ReturnType<typeof pollLive> | undefined;
  if (live) {
    document.getElementById('liveflag')!.hidden = false;
    poll = pollLive(
      async resumed => {
        const updateSchedule = resumed || Date.now() - scheduleAt >= 28_000;
        let scheduleOk = true;
        if (updateSchedule) {
          try {
            await refresh();
            scheduleAt = Date.now();
          } catch {
            scheduleOk = false;
          }
        }
        const scheduleChanged = updateSchedule && scheduleOk;
        const scoresOk = await liveTick(!scheduleChanged);
        if (scheduleChanged) {
          repaintSchedule();
          setText(document.getElementById('updated'), `· updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`);
        }
        const ok = scheduleOk && scoresOk !== false;
        if (ok) clearBoardError();
        else showBoardError();
        return ok;
      },
      () => (isPushing() ? PUSH_TICK : LIVE_TICK),
    );
    stopPolling = () => {
      poll?.stop();
      unwatch(onPush);
    };
    document.addEventListener('astro:before-swap', stopPolling, { once: true });
  } else if (!document.hidden && (t.end >= today || !isComplete)) {
    void refresh()
      .then(async () => {
        await liveTick(false);
        repaintSchedule();
        clearBoardError();
      })
      .catch(() => {
        showBoardError();
      });
  }
}
document.addEventListener('astro:page-load', init);
