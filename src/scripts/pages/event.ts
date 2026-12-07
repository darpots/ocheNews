// Browser script for /tournament/[id] (moved out of the page so it can be checked and tested on its own).
import { API, normaliseTournament, fixtureStatsUrl, slimStats, applyLive, onBreak } from '../../lib/pdc.mjs';
import { patch, patchElement, setText } from '../../lib/morph.mjs';
import { liveFor, watchLive, unwatch, isPushing, currentLeg, warmPush, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { matchDays, renderDay, renderTabs, progress, fixtureRow, renderDraw, renderBlog } from '../../lib/render-matches.mjs';
import { markFollowed } from '../../lib/follow.mjs';
import { ukDate } from '../../lib/html.mjs';

let poll: number | undefined;
function init() {
  const board = document.getElementById('board');
  if (!board) {
    clearInterval(poll);
    return;
  }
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
    if (loading) return;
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
      want.forEach(({ f }: any) => triedAt.set(f.id, Date.now()));
      let i = 0;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          while (i < want.length) {
            const { f, stage, sets } = want[i++];
            try {
              const res = await fetch(fixtureStatsUrl(f.id), { cache: 'no-store' });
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
      const gaps = want.filter(({ f }: any) => !f.stats);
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
  // The day in the address (?day=, set as days are picked and by the match page's
  // back link) wins, so leaving a match returns to the same day.
  const asked = new URLSearchParams(location.search).get('day');
  let current = asked && (asked === 'all' ? days.length > 1 : days.includes(asked)) ? asked : def;
  const remember = () => {
    const u = new URL(location.href);
    if (current === def) u.searchParams.delete('day');
    else u.searchParams.set('day', current);
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    try {
      sessionStorage.setItem(`oche-day:${t.id}`, current);
    } catch {
      /* storage blocked */
    }
  };
  remember();
  const live = t.start <= today && t.end >= today;
  const empty = () =>
    t.draw?.matches?.length
      ? `<div class="empty"><h3>The draw is out</h3><p>The order of play appears here as soon as the PDC publishes it. <a href="#draw" data-show-draw>See the full draw</a>.</p></div>`
      : t.start > today
        ? `<div class="empty"><h3>The draw isn't out yet</h3><p>The full schedule appears here as soon as the PDC publishes the draw and order of play.</p></div>`
        : `<div class="empty"><h3>No matches published</h3><p>The PDC hasn't published fixtures for this event.</p></div>`;

  const paint = (animate = false) => {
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
      (days.length > 1
        ? `<button class="day all${current === 'all' ? ' on' : ''}" data-day="all" aria-pressed="${current === 'all'}"><span>Every</span><b>All days</b></button>`
        : '') + renderTabs(days, current),
    );
    patch(
      board,
      current === 'all'
        ? days
            .map(
              d =>
                `<div class="dayblock"><h2 class="dayhead">${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>${renderDay(t, d, portraits)}</div>`,
            )
            .join('')
        : renderDay(t, current, portraits),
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
    patch(document.getElementById('tblog'), renderBlog(t, current === 'all' ? def : current, blogNews || [], live));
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
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-day]');
    if (!b) return;
    current = b.dataset.day!;
    remember();
    paint();
  });
  paint();

  // Live refresh straight from the PDC feed while the event is on.
  const refresh = async () => {
    if (document.hidden) return;
    try {
      const res = await fetch(`${API.tournaments}${t.id}`, { cache: 'no-store' });
      if (!res.ok) return;
      const fresh = normaliseTournament(await res.json());
      // Keep the published draw until the feed has fixtures of its own.
      if (!fresh.stages.some((s: any) => s.fixtures.length) && t.draw) (fresh as typeof fresh & { draw?: unknown }).draw = t.draw;
      t = fresh;
      merge();
      liveSig = '';
      await liveTick().catch(() => {});
      ({ days } = matchDays(t, today));
      if (current !== 'all' && !days.includes(current)) current = matchDays(t, today).def;
      paint(true);
      if (live) setText(document.getElementById('updated'), `· updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`);
    } catch {
      /* keep showing the last good data */
    }
  };
  // Live scores and averages from PDC's live data every few seconds; the
  // board only redraws when something changed.
  let liveSig = '',
    lastTick = 0;
  const liveIds = () =>
    t.stages
      .flatMap((s: any) => s.fixtures)
      .filter((f: any) => (f.date === today && f.status !== 'result') || (f.date === today && !f.stats) || f.statsLive)
      .map((f: any) => f.id);
  const liveTick = async () => {
    if (document.hidden) return;
    lastTick = Date.now();
    const ids = liveIds();
    if (!ids.length) return;
    const lv = await liveFor(t.id, ids);
    // Matches under way: have PDC push every change to us.
    const inPlay = [...lv.values()].filter((m: any) => m.status === 'live').map((m: any) => String(m.id));
    if (inPlay.length) watchLive(t.id, inPlay, onPush);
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
    if (sig === liveSig) return;
    liveSig = sig;
    applyLive(t, lv);
    t.stages.forEach((s: any) =>
      s.fixtures.forEach((f: any) => {
        f.legNow = f.status === 'live' ? legs.get(String(f.id)) || null : null;
      }),
    );
    paint(true);
  };
  const onPush = () => {
    liveTick().catch(() => {});
  };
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
  // The hero's Follow a player button: open the draw at its player picker.
  document.querySelector('[data-follow-draw]')?.addEventListener('click', e => {
    e.preventDefault();
    show('draw');
    history.replaceState(history.state, '', location.pathname + location.search + '#draw');
    document.querySelector('.viewtabs')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
    (document.getElementById('drfollow') as HTMLSelectElement | null)?.focus({ preventScroll: true });
  });
  document.querySelector('[data-open-news]')?.addEventListener('click', e => {
    e.preventDefault();
    show('news');
    history.replaceState(history.state, '', location.pathname + location.search + '#news');
    document.querySelector('.viewtabs')!.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  clearInterval(poll);
  if (live) {
    document.getElementById('liveflag')!.hidden = false;
    // Ask for the live scores and fetch the push client while the event feed loads,
    // not one after the other (the first live tick reuses this request).
    const ids = liveIds();
    if (ids.length) {
      liveFor(t.id, ids).catch(() => {});
      warmPush();
    }
    refresh();
    let n = 0;
    // Polls only when push isn't running; otherwise a slow safety check. The schedule is re-read every ~30s.
    poll = window.setInterval(() => {
      if (++n % 4 === 0) refresh();
      else if (!isPushing() || Date.now() - lastTick > PUSH_TICK) liveTick().catch(() => {});
    }, LIVE_TICK);
    document.addEventListener('astro:before-swap', () => unwatch(onPush), { once: true });
  } else if (t.end >= today || !isComplete) refresh();
}
document.addEventListener('astro:page-load', init);
