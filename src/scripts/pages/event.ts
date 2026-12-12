// Browser script for /tournament/[id] (moved out of the page so it can be checked and tested on its own).
import { normaliseTournament, fixtureStatsUrl, slimStats, applyLive, onBreak } from '../../lib/pdc.mjs';
import { patch, patchElement, setText } from '../../lib/morph.mjs';
import { fetchTournament, liveFor, liveDown, isLiveNow, watchLive, unwatch, isPushing, currentLeg, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { fetchLive, idlePollDelay, pollLive } from '../../lib/live-poll.mjs';
import { matchDays, matchRounds, roundFor, renderRound, renderTabs, progress, fixtureRow, hasDraw, renderDraw, renderBlog } from '../../lib/render-matches.mjs';
import { retainScheduleResults } from '../../lib/schedule.mjs';
import { updateAge } from '../../lib/format.mjs';
import { markFollowed } from '../../lib/follow.mjs';
import { ukDate } from '../../lib/html.mjs';
import { emptyHtml, errorHtml, setBusy, skelHtml } from '../site/states';

let stopPolling: (() => void) | undefined;
function init() {
  stopPolling?.();
  const board = document.getElementById('board');
  if (!board) return;
  const { t: initial, portraits, blogNews } = JSON.parse(document.getElementById('t-data')!.textContent!);
  const strip = document.getElementById('days')!;
  const drawBox = document.getElementById('tdrawin');
  const blog = document.getElementById('tblog');
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"][data-view]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const scrollBehavior = () => (motion.matches ? 'auto' : 'smooth');
  let visible = 'schedule';
  let revision = 0;
  let drawRevision = -1;
  let blogKey = '';
  let scheduleKey = '';
  let frame = 0;
  let animatePending = false;
  let buttonMarkup = '';
  let lastUpdated = 0;
  const isComplete = initial.stages.length > 0 && initial.stages.every((s: any) => s.fixtures.every((f: any) => f.status === 'result'));
  let t = initial;
  const fixtures = () => t.stages.flatMap((s: any) => s.fixtures);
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
    if (loading || visible !== 'schedule' || document.hidden || !navigator.onLine) return;
    loading = true;
    try {
      const showStats = (id: string, stage: string, sets: boolean, stats: any, statsLive: boolean) => {
        // A schedule refresh may have replaced the fixture while stats were loading.
        const f = fixtures().find((match: any) => match.id === id);
        if (!f || (statsLive && f.stats && !f.statsLive)) return;
        Object.assign(f, { stats, statsLive });
        const li = board!.querySelector<HTMLElement>(`.fx[data-id="${id}"]`);
        if (li && visible === 'schedule') patchElement(li, fixtureRow({ ...f, stage, sets }, portraits)).classList.add('stats-in');
      };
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
              statsCache.set(f.id, st);
              showStats(f.id, stage, sets, st, false);
            } catch {
              /* stats are optional */
            }
          }
        }),
      );
      // No official stats yet: use the live figures until they arrive.
      const gaps = want.slice(0, i).filter(({ f }: any) => !f.stats && !statsCache.has(f.id));
      if (gaps.length && !idleDelay()) {
        const lv = await liveFor(
          t.id,
          gaps.map(({ f }: any) => f.id),
        );
        for (const { f, stage, sets } of gaps) {
          const m = lv.get(String(f.id));
          if (!m?.stats) continue;
          showStats(f.id, stage, sets, m.stats, true);
        }
      }
    } finally {
      loading = false;
    }
  }
  let today = ukDate();
  const plan = matchDays(t, today);
  let days = plan.days;
  let def = plan.def;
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
    if (boardError?.hidden) {
      boardError.innerHTML = errorHtml('Could not update live scores. Check your connection and try again.', {
        retryAttr: 'data-event-retry',
        inline: true,
      });
      boardError.hidden = false;
    }
  };

  const centerRound = (smooth = false) => {
    const on = strip.querySelector<HTMLElement>('.day[aria-pressed="true"], .day.on');
    if (!on) return;
    strip.scrollTo({
      left: strip.scrollLeft + on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2,
      behavior: smooth ? scrollBehavior() : 'auto',
    });
  };

  const paintSchedule = (animate = false) => {
    setBusy(board, false);
    if (!days.length) {
      patch(strip, '');
      patch(board, empty());
      return;
    }
    const key = `${revision}:${current}`;
    if (key === scheduleKey) {
      void loadStats();
      return;
    }
    scheduleKey = key;
    const first = !buttonMarkup;
    const next = renderTabs(rounds, current);
    if (next !== buttonMarkup) {
      patch(strip, next);
      buttonMarkup = next;
    }
    if (!animate || first) centerRound(!first);
    const before = animate ? new Map([...board.querySelectorAll<HTMLElement>('.fx')].map(li => [li.dataset.id, li.dataset.sig])) : null;
    patch(board, renderRound(t, rounds, current, portraits));
    markFollowed(board);
    if (before) {
      for (const li of board.querySelectorAll<HTMLElement>('.fx')) {
        if (before.has(li.dataset.id) && before.get(li.dataset.id) !== li.dataset.sig) li.classList.add('flash');
      }
    }
    void loadStats();
  };
  board.addEventListener('animationend', e => {
    if (e.animationName === 'flash') (e.target as HTMLElement).classList.remove('flash');
  });

  const paintView = (animate = false) => {
    if (visible === 'schedule') paintSchedule(animate);
    if (visible === 'blog') {
      const day = current === 'all' ? def : blogDay();
      const key = `${revision}:${day}`;
      if (blogKey !== key) {
        patch(blog, renderBlog(t, day, blogNews || [], live));
        blogKey = key;
      }
    }
    if (visible === 'draw' && drawRevision !== revision) {
      patch(drawBox, renderDraw(t));
      followPath();
      drawRevision = revision;
    }
  };

  const updateStamp = () => {
    if (lastUpdated) setText(document.getElementById('updated'), `· updated ${updateAge(lastUpdated)}`);
  };
  const repaint = (animate = false) => {
    animatePending ||= animate;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      tabs.find(b => b.dataset.view === 'draw')!.hidden = !hasDraw(t);
      tabs.find(b => b.dataset.view === 'blog')!.hidden = !days.length;
      const p = progress(t);
      document.getElementById('prog')!.hidden = !p.total;
      document.getElementById('pfill')!.style.width = p.pct + '%';
      setText(document.getElementById('pdone'), String(p.done));
      setText(document.getElementById('ptotal'), String(p.total));
      updateStamp();
      paintView(animatePending);
      animatePending = false;
    });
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
    const draw = drawBox?.querySelector<HTMLElement>('.draw');
    if (!draw || !pick) return;
    // The list of players, alphabetical by first name, rebuilt only when the draw gains names.
    const names = new Map<string, string>();
    draw.querySelectorAll<HTMLElement>('.dr-p[data-pid]').forEach(el => names.set(el.dataset.pid!, el.dataset.pname!));
    if (pick.options.length - 1 !== names.size || [...pick.options].slice(1).some(option => names.get(option.value) !== option.text)) {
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
    if (scroll && furthest) (furthest as HTMLElement).scrollIntoView({ behavior: scrollBehavior(), block: 'center', inline: 'center' });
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
  strip.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-round]');
    if (!b || b.dataset.round === current) return;
    current = b.dataset.round!;
    remember();
    repaint();
  });

  // Live refresh straight from the PDC feed while the event is on.
  let feed: unknown;
  let scheduleSig = '';
  const refresh = async () => {
    const data = await fetchTournament(t.id);
    if (data === feed) return false;
    feed = data;
    const fresh = normaliseTournament(data);
    // Keep the published draw until the feed has fixtures of its own.
    if (!fresh.stages.some((s: any) => s.fixtures.length) && t.draw) (fresh as typeof fresh & { draw?: unknown }).draw = t.draw;
    const sig = JSON.stringify(fresh);
    if (sig === scheduleSig) return false;
    scheduleSig = sig;
    retainScheduleResults(fresh.stages, t.stages);
    t = fresh;
    merge();
    liveSig = '';
    return true;
  };
  const repaintSchedule = () => {
    ({ days, def } = matchDays(t, today));
    ({ rounds, def: defRound } = matchRounds(t, today));
    if (current !== 'all' && !rounds.some(r => r.key === current)) current = defRound;
    revision++;
    repaint(true);
  };
  // Live scores and averages from PDC's live data every few seconds.
  let liveSig = '';
  const idleDelay = () => idlePollDelay(fixtures().map((f: any) => (f.status !== 'result' && isLiveNow(f.id) ? { ...f, status: 'live' } : f)));
  const liveIds = () =>
    fixtures()
      .filter((f: any) => (f.date === today && f.status !== 'result') || (f.date === today && !f.stats) || f.statsLive)
      .map((f: any) => f.id);
  const liveTick = async (redraw = true) => {
    if (document.hidden) return;
    if (live && idleDelay()) {
      unwatch(onPush);
      return;
    }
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
    if (redraw) {
      revision++;
      repaint(true);
    }
    return !liveDown(lv);
  };
  const onPush = () => poll?.refresh();
  const show = (view: string) => {
    if (!tabs.some(b => b.dataset.view === view && !b.hidden)) return;
    visible = view;
    for (const b of tabs) {
      const selected = b.dataset.view === view;
      b.setAttribute('aria-selected', String(selected));
      document.getElementById(b.getAttribute('aria-controls')!)!.hidden = !selected;
    }
    repaint();
  };
  tabs.forEach(b =>
    b.addEventListener('click', () => {
      show(b.dataset.view!);
      history.replaceState(history.state, '', location.pathname + location.search + (b.dataset.view === 'schedule' ? '' : `#${b.dataset.view}`));
    }),
  );
  if (['#news', '#draw', '#prize', '#blog', '#stats'].includes(location.hash)) show(location.hash.slice(1));
  if (visible === 'schedule') {
    if (days.length) {
      if (board.dataset.today !== today || board.dataset.round !== current) repaint();
      else {
        buttonMarkup = renderTabs(rounds, current);
        scheduleKey = `${revision}:${current}`;
        centerRound(false);
        void loadStats();
      }
    } else if (live || (!document.hidden && (t.end >= today || !isComplete))) setBusy(board, true);
    else paintSchedule();
  }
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
    document.querySelector('.viewtabs')!.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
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
  let wasIdle = false;
  let poll: ReturnType<typeof pollLive> | undefined;
  if (live) {
    const stampTimer = window.setInterval(updateStamp, 5_000);
    poll = pollLive(
      async resumed => {
        const date = ukDate();
        if (today !== date) {
          const isDefault = current === defRound;
          today = date;
          if (isDefault) current = matchRounds(t, today).def;
          repaintSchedule();
        }
        const idle = idleDelay() > 0;
        const updateSchedule = resumed || !scheduleAt || idle || wasIdle || Date.now() - scheduleAt >= 28_000;
        wasIdle = idle;
        let scheduleOk = true;
        let scheduleChanged = false;
        if (updateSchedule) {
          try {
            scheduleChanged = await refresh();
            scheduleAt = Date.now();
          } catch {
            scheduleOk = false;
          }
        }
        const scoresOk = await liveTick(!scheduleChanged);
        if (scheduleChanged) repaintSchedule();
        const ok = scheduleOk && scoresOk !== false;
        if (ok) {
          lastUpdated = Date.now();
          updateStamp();
          clearBoardError();
        } else showBoardError();
        return ok;
      },
      () => idleDelay() || (isPushing() ? PUSH_TICK : LIVE_TICK),
    );
    stopPolling = () => {
      poll?.stop();
      window.clearInterval(stampTimer);
      cancelAnimationFrame(frame);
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
