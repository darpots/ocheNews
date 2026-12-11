import { liveScore, withSchedule } from '../../lib/pdc.mjs';
import { notifyLive } from '../../lib/follow.mjs';
import { liveFor, liveDown, watchLive, isPushing, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { ukDate } from '../../lib/html.mjs';

// While the current event is on, track which matches are in play: it lights the Live pill in
// the home page's "What's on" strip and sends followed-player notifications. The schedule is re-read every 30 seconds;
// live scores come from PDC's live data every few seconds.
(() => {
  const found = document.getElementById('livebar');
  if (!found) return;
  const bar: HTMLElement = found;
  const { id, start = '', end = '', name = '' } = bar.dataset;
  const today = () => ukDate();
  if (!(start <= today() && end >= today())) return;
  const surname = (p: any) => p?.lastName || '';
  let feed: any[] | null = null,
    feedAt = 0,
    lastRun = 0,
    lastOk = 0,
    showingLive = false;
  // After a minute without a good refresh while a match is on, the scores dim and say so.
  const staleTag = document.getElementById('lb-stale');
  const loadedAt = Date.now();
  const markStale = () => {
    // No good refresh yet after 30s (the feed is down or unreachable), or none for a minute while scores show.
    const stale = lastOk ? showingLive && Date.now() - lastOk > 60_000 : Date.now() - loadedAt > 30_000;
    bar.classList.toggle('stale', stale);
    if (staleTag && staleTag.hidden === stale) staleTag.hidden = !stale;
    if (staleTag && stale) staleTag.textContent = lastOk ? 'Reconnecting…' : 'Scores unavailable';
  };
  async function tick() {
    if (document.hidden) return;
    lastRun = Date.now();
    try {
      if (!feed || Date.now() - feedAt > 28_000) {
        const a = (await (await fetch(`https://tournaments.darts.web.gc.pdcservices.co.uk/v2/${id}`, { cache: 'no-store' })).json()).data.attributes;
        feed = (a.stages || [])
          .flatMap((s: any) => (s.fixtures || []).map((f: any) => withSchedule(id, { ...f, stage: s.stage?.name, sets: (s.numberOfSets || 0) > 1 })))
          .filter(
            (f: any) => f.participant1?.lastName && f.participant2?.lastName && !/to be confirmed/i.test(f.participant1.lastName + f.participant2.lastName),
          );
        feedAt = Date.now();
      }
      const list: any[] = feed!;
      const d = today();
      // Live scores laid over the schedule (the official result wins once it's in).
      const lv = await liveFor(
        id!,
        list.filter((f: any) => f.startDate === d).map((f: any) => String(f.fixtureID)),
      );
      const fx = list.map((f: any) => {
        const m = lv.get(String(f.fixtureID));
        if (!m || m.status === 'upcoming' || /result/i.test(f.status)) return f;
        const [s1, s2] = liveScore(m, f.sets);
        return { ...f, participant1Score: s1, participant2Score: s2, status: m.status === 'live' ? 'Live' : 'Result' };
      });
      // The public feed only updates when a match finishes, so a match counts as
      // "on now" once its start time has passed and it has no result yet.
      const nowLdn = new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });
      const pending = fx
        .filter((f: any) => f.startDate === d && !/result/i.test(f.status))
        .sort((x: any, y: any) => (x.startTime || '').localeCompare(y.startTime || '') || (x.scheduleOrder ?? 0) - (y.scheduleOrder ?? 0));
      // Only today's matches: the public feed can leave yesterday's match marked live.
      const live = fx
        .filter((f: any) => /live|progress/i.test(f.status) && (f.startDate === d || lv.get(String(f.fixtureID))?.status === 'live'))
        .concat(pending.filter((f: any) => !/live|progress/i.test(f.status) && (f.startTime || '99').slice(0, 5) <= nowLdn).slice(-1));
      // Followed players: a notification when their match starts.
      notifyLive(
        live
          .filter((f: any) => /live|progress/i.test(f.status))
          .map((f: any) => ({
            id: f.fixtureID,
            p1: { id: f.participant1?.participantID, name: `${f.participant1?.firstName} ${f.participant1?.lastName}` },
            p2: { id: f.participant2?.participantID, name: `${f.participant2?.firstName} ${f.participant2?.lastName}` },
            label: `${surname(f.participant1)} v ${surname(f.participant2)} · ${name}`,
          })),
      );
      // Matches under way: PDC pushes every change to us, on every page, over the one
      // live connection the whole site shares (the page underneath reads the same data).
      // Direct fetches are only a fallback while that connection is quiet.
      if (live.filter((f: any) => /live|progress/i.test(f.status)).length)
        watchLive(
          id!,
          live.filter((f: any) => /live|progress/i.test(f.status)).map((f: any) => String(f.fixtureID)),
          tick,
        );
      // The Live pill in the home page's "What's on" strip: on while a match of this event is in play.
      showingLive = live.length > 0;
      if (!liveDown()) lastOk = Date.now();
      document.querySelectorAll<HTMLElement>(`[data-ds-live="${id}"]`).forEach(pill => {
        if (pill.hidden === showingLive) pill.hidden = !showingLive;
      });
      // And its line ("3 of 4 played"), which the build fixed: count today's matches from the feed.
      const todays = fx.filter((f: any) => f.startDate === d);
      if (todays.length) {
        const done = todays.filter((f: any) => /result/i.test(f.status)).length;
        const on = todays.some((f: any) => /live|progress/i.test(f.status));
        const n = `${todays.length} match${todays.length === 1 ? '' : 'es'}`;
        const head = on ? `Match ${Math.min(done + 1, todays.length)} of ${todays.length} on now` : done ? `${done} of ${n} played` : '';
        document.querySelectorAll<HTMLElement>(`[data-ds-line="${id}"]`).forEach(el => {
          const text = head ? `${head}${el.dataset.rest}` : '';
          if (text && el.textContent !== text) el.textContent = text;
        });
      }
    } catch {
      /* keep the last state; markStale flags it after a minute */
    }
    markStale();
  }
  tick();
  // Polls only when push isn't running; otherwise a slow safety check.
  setInterval(() => {
    if (!isPushing() || Date.now() - lastRun > PUSH_TICK) tick();
    markStale();
  }, LIVE_TICK);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });
})();
