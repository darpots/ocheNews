// Browser script for /index (moved out of the page so it can be checked and tested on its own).
import { normaliseTournament, applyLive, surnameOf, legResult, legSummary } from '../../lib/pdc.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import {
  fetchTournament,
  liveFor,
  liveDown,
  watchLive,
  unwatch,
  isPushing,
  isLiveNow,
  currentLeg,
  syncedMatch,
  LIVE_TICK,
  PUSH_TICK,
} from '../../lib/live-client.mjs';
import { idlePollDelay, pollLive } from '../../lib/live-poll.mjs';
import { matchday, featureTile, oopList, tapeInner } from '../../lib/feature.mjs';
import { retainScheduleResults } from '../../lib/schedule.mjs';
import { markFollowed } from '../../lib/follow.mjs';
import { watchWins, watch180, heldThrow } from '../../lib/leg-flash.mjs';
import { ukDate } from '../../lib/html.mjs';
import { snapshotTime, ukHHMM, updateAge } from '../../lib/format.mjs';
import { errorHtml } from '../site/states';
import { getDelay, holdingLabel, onDelayTick } from '../../lib/tv-delay.mjs';

let timer: number | undefined;
let staleTimer: number | undefined;
let holdTimer: number | undefined; // ends the hold on the throw after a 180
function init() {
  clearInterval(timer);
  clearInterval(staleTimer);
  const box = document.getElementById('feature');
  // Players with a profile here: their picture and name in the feature link to it.
  const profileLinks = JSON.parse(document.getElementById('profile-links')?.textContent || '{}') as Record<string, string>;
  // 12-month stats for each of today's matches, by match id (see the tale of the tape).
  const tapes = JSON.parse(document.getElementById('tape-data')?.textContent || '{}') as Record<string, [string, string, string][]>;
  markFollowed(document.getElementById('oop') || undefined);
  if (!box) return;
  // The tile's content (redrawn in place); the freshness line and status sit outside it.
  const inner = document.getElementById('feature-in') || box;
  const today = () => ukDate();

  // Countdown to the next event's first match (its UK start time, else midday) when nothing is on.
  const count = box.querySelector<HTMLElement>('[data-count]');
  if (count) {
    const target = Date.parse(count.dataset.count!);
    const soon = box.querySelector<HTMLElement>('.ne-soon');
    const tick = () => {
      if (document.hidden) return;
      const s = Math.max(0, (target - Date.now()) / 1000);
      // At zero the page is about to switch to the match itself (it is rebuilt hourly): say so.
      if (soon && (soon.hidden !== s > 0 || count.hidden !== !(s > 0))) {
        soon.hidden = s > 0;
        count.hidden = !(s > 0);
      }
      const v: Record<string, number> = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60 };
      count
        .querySelectorAll<HTMLElement>('[data-u]')
        .forEach(el => setText(el, el.dataset.u === 'd' ? String(v.d) : String(v[el.dataset.u!]).padStart(2, '0')));
    };
    tick();
    timer = window.setInterval(tick, 30_000);
  }

  // While the event is on: the schedule is re-read every 30 seconds and the
  // live score and averages every few seconds; tiles redraw only on change.
  if (box.dataset.on) {
    const initialResults = JSON.parse(document.getElementById('oop-results')?.textContent || '[]');
    const oop = document.getElementById('oop')!;
    const oopEmpty = document.getElementById('oop-empty')!;
    let shownStages: ReturnType<typeof normaliseTournament>['stages'] = [];
    let shownDelay = getDelay();
    let base: any = null,
      feed: unknown,
      lastOk = 0,
      fetchFailed = false,
      // A match was on when the page was built: until the first good refresh, that's what's showing.
      inPlayNow = box.dataset.mode === 'now',
      said = '';
    const fresh = document.getElementById('ft-fresh');
    const status = document.getElementById('ft-status');
    // The TV sync countdown sits between the players, above the score (drawn empty by featureTile).
    let holdKey: string | null = null;
    const showHolding = () => {
      const note = inner.querySelector<HTMLElement>('.ft-hold');
      if (!note) return;
      const label = holdingLabel(holdKey);
      setText(note, label);
      note.hidden = !label;
    };
    const stopHolding = onDelayTick(showHolding);
    // The freshness region announces failures and stale scores, and stays quiet during normal updates.
    const error = (message: string) => errorHtml(message, { retryAttr: 'data-home-retry', inline: true }).replace(' role="alert"', '');
    const loadedAt = Date.now();
    const builtAt = Number(box.dataset.built) || loadedAt;
    const showFresh = () => {
      if (!fresh) return;
      if (!lastOk) {
        const cold = fetchFailed || (inPlayNow && (!navigator.onLine || Date.now() - loadedAt > 30_000));
        box.classList.toggle('stale', cold && inPlayNow);
        fresh.setAttribute('aria-live', cold ? 'polite' : 'off');
        if (!cold) return;
        patch(fresh, error(`Could not reach live scores. Showing scores from ${snapshotTime(builtAt)}.`));
      } else {
        const stale = fetchFailed || !navigator.onLine || (inPlayNow && Date.now() - lastOk > 60_000);
        box.classList.toggle('stale', stale);
        // Screen readers hear when scores stop updating, not every routine "Updated" tick.
        fresh.setAttribute('aria-live', stale ? 'polite' : 'off');
        patch(fresh, stale ? error(`Could not update live scores. Last update ${snapshotTime(lastOk)}.`) : `<span>Updated ${updateAge(lastOk)}</span>`);
      }
      if (fresh.hidden) fresh.hidden = false;
    };
    const onRetryClick = (e: Event) => {
      if (!(e.target as HTMLElement).closest('[data-home-retry]')) return;
      fetchFailed = false;
      void refresh()
        .then(ok => {
          fetchFailed = ok === false;
        })
        .catch(() => {
          fetchFailed = true;
        })
        .finally(showFresh);
    };
    fresh?.addEventListener('click', onRetryClick);
    window.addEventListener('offline', showFresh);
    showFresh();
    staleTimer = window.setInterval(() => {
      if (!document.hidden) showFresh();
    }, 5_000);
    // Patched in place: only the scores or rows that changed are touched.
    const draw = (el: HTMLElement, html: string) => patch(el, html);
    const onPush = () => poll.refresh();
    const idleDelay = () =>
      base
        ? idlePollDelay(base.stages.flatMap((s: any) => s.fixtures.map((f: any) => (f.status !== 'result' && isLiveNow(f.id) ? { ...f, status: 'live' } : f))))
        : 0;
    const refresh = async () => {
      const fresh = await fetchTournament(box.dataset.id!);
      if (fresh !== feed) {
        const next = normaliseTournament(fresh);
        retainScheduleResults(next.stages, base?.stages ?? initialResults);
        base = next;
        feed = fresh;
      }
      const idle = idleDelay() > 0;
      if (idle) unwatch(onPush);
      const ids = idle
        ? []
        : base.stages
            .flatMap((s: any) => s.fixtures)
            .filter((f: any) => f.date === today())
            .map((f: any) => f.id);
      const lv = await liveFor(box.dataset.id!, ids);
      const t = structuredClone(base);
      const delay = getDelay();
      const synced = new Map<string, NonNullable<Awaited<ReturnType<typeof syncedMatch>>>>();
      if (!idle && delay) {
        const scheduled = matchday(t, today(), ukHHMM());
        // Check the latest result too: the schedule can mark a match finished
        // before the winning dart reaches the viewer's TV.
        const candidates = new Set([scheduled.now, ...scheduled.todays.filter(f => isLiveNow(f.id)), scheduled.results.find(f => f.date === today())]);
        await Promise.all(
          [...candidates].filter(Boolean).map(async f => {
            const id = String(f.id);
            const view = await syncedMatch(box.dataset.id!, id);
            if (view) synced.set(id, view);
          }),
        );
        for (const stage of t.stages)
          for (const f of stage.fixtures) {
            const id = String(f.id);
            const view = synced.get(id);
            if (!view) continue;
            if (view.match) lv.set(id, view.match);
            else lv.delete(id);
            if (!view.legs) continue;
            // Clear the schedule's undelayed result and let the TV score fill it in.
            Object.assign(f, { status: view.holdKey && !view.match ? 'live' : 'upcoming', s1: null, s2: null, stats: null, winner: null });
          }
      }
      applyLive(t, lv);
      const md = matchday(t, today(), ukHHMM());
      // Matches under way: have PDC push every change to us.
      const inPlay = ids.filter(isLiveNow);
      if (inPlay.length) void watchLive(box.dataset.id!, inPlay, onPush);
      const pick = md.now ? [md.now, 'now'] : md.next ? [md.next, 'next'] : md.results[0] ? [md.results[0], 'result'] : null;
      // The leg in play: what each player needs.
      if (md.now?.status === 'live') {
        const id = String(md.now.id);
        const view = synced.get(id);
        if (view?.legs) {
          const leg = view.legs.find(l => l.setNumber === (view.match?.set || 1) && l.legNumber === view.match?.leg);
          if (leg) {
            const prev = view.legs[view.legs.indexOf(leg) - 1];
            const first = prev?.visits[0];
            md.now.legNow = legSummary(leg, view.match, first ? (first.isParticipant1 ? 0 : 1) : null, prev?.lastAt, legResult(prev));
          }
        } else {
          md.now.legNow = await currentLeg(box.dataset.id!, lv.get(id)).catch(() => null);
        }
      }
      // "Leg · name" flash when a leg or set is won in the featured match.
      if (md.now?.status === 'live' && (!synced.has(String(md.now.id)) || synced.get(String(md.now.id))?.match))
        watchWins(
          md.now.id,
          md.now.fmt?.sets ? (md.now as any).liveLegs || [0, 0] : [md.now.s1 ?? 0, md.now.s2 ?? 0],
          md.now.fmt?.sets ? [md.now.s1 ?? 0, md.now.s2 ?? 0] : null,
          [surnameOf(md.now.p1), surnameOf(md.now.p2)],
          '.feature .ft-legs, .feature .ft-mid',
          { fmt: md.now.fmt },
        );
      if (md.now?.status === 'live' && (md.now as any).legNow) {
        const l = (md.now as any).legNow;
        watch180(md.now.id, l.set, l.leg, l.visits, [surnameOf(md.now.p1), surnameOf(md.now.p2)], ['.feature .ft-big.l .ft-num', '.feature .ft-big.r .ft-num']);
        // After a 180 the throw stays with whoever hit it until the sticker has gone.
        const hold = heldThrow(md.now.id, l.dartsIn);
        clearTimeout(holdTimer);
        if (hold) {
          l.throwing = hold.k;
          l.holdK = hold.k;
          holdTimer = window.setTimeout(onPush, hold.left + 50);
        }
      }
      if (pick) draw(inner, featureTile(pick[0] as any, pick[1] as string, box.dataset.name!, pick[1] === 'now' ? md.also : [], profileLinks));
      holdKey = pick ? (synced.get(String((pick[0] as any).id))?.holdKey ?? null) : null;
      showHolding();
      // The tale of the tape and the Match centre button follow the match the tile shows.
      if (pick) {
        const f = pick[0] as any;
        const rows = tapes[String(f.id)];
        const tapeEl = document.getElementById('tape');
        if (tapeEl) {
          if (rows) patch(tapeEl, tapeInner(f, rows));
          if (tapeEl.hidden !== !rows) tapeEl.hidden = !rows;
        }
        const mc = document.getElementById('ft-mc') as HTMLAnchorElement | null;
        if (mc && mc.getAttribute('href') !== `/match?id=${f.id}`) mc.href = `/match?id=${f.id}`;
      }
      // Keep results already shown at this TV delay through gaps in the live feed.
      if (delay === shownDelay) retainScheduleResults(t.stages, shownStages);
      shownStages = t.stages;
      shownDelay = delay;
      const order = matchday(t, today(), ukHHMM()).todays;
      const leadId = pick ? String((pick[0] as any).id) : '';
      draw(oop, oopList(order, leadId));
      oop.hidden = !order.length;
      oopEmpty.hidden = !!order.length;
      const oopNote = document.getElementById('oop-note');
      if (oopNote && order.length) setText(oopNote, `Times UK. Scores in ${order.some(f => f.fmt?.sets) ? 'sets' : 'legs'}. # world ranking, Q qualifier.`);
      markFollowed(oop);
      // Only a good refresh if the live scores came back too, not just the schedule.
      if (!liveDown(lv)) lastOk = Date.now();
      inPlayNow = !!md.now;
      // Screen readers hear the match score when it changes, not the whole tile.
      if (status && md.now && md.now.status === 'live') {
        const line = `${surnameOf(md.now.p1)} ${md.now.s1 ?? 0}, ${surnameOf(md.now.p2)} ${md.now.s2 ?? 0}`;
        if (line !== said) {
          said = line;
          status.textContent = line;
        }
      }
      return !liveDown(lv);
    };
    const poll = pollLive(
      () =>
        refresh()
          .then(ok => {
            fetchFailed = ok === false;
            return ok;
          })
          .catch(err => {
            fetchFailed = true;
            throw err;
          })
          .finally(showFresh),
      () => idleDelay() || (isPushing() ? PUSH_TICK : LIVE_TICK),
    );
    document.addEventListener(
      'astro:before-swap',
      () => {
        poll.stop();
        unwatch(onPush);
        window.removeEventListener('offline', showFresh);
        fresh?.removeEventListener('click', onRetryClick);
        clearInterval(staleTimer);
        clearTimeout(holdTimer);
        stopHolding();
      },
      { once: true },
    );
  }
}
document.addEventListener('astro:page-load', init);
