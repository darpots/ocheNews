import { liveScore, onBreak, withSchedule } from '../../lib/pdc.mjs';
import { ukTime, scoreHtml } from '../../lib/format.mjs';
import { followed, notifyLive } from '../../lib/follow.mjs';
import { liveFor, liveDown, watchLive, isPushing, currentLeg, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { patch } from '../../lib/morph.mjs';
import { esc, ukDate } from '../../lib/html.mjs';

// While the current event is on, show live scores (or what's next today)
// under the menu on every page. The schedule is re-read every 30 seconds;
// live scores come from PDC's live data every few seconds.
(() => {
  const found = document.getElementById('livebar');
  if (!found) return;
  const bar: HTMLElement = found;
  const inner = bar.querySelector<HTMLElement>('.lb-in')!;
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
      const upcoming = pending.filter((f: any) => !live.includes(f));
      // Followed players: a star in the bar, and a notification when their match starts.
      const fav = new Set(followed().map((p: any) => p.id));
      const starred = (f: any) => fav.has(String(f.participant1?.participantID)) || fav.has(String(f.participant2?.participantID));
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
      // Players on a break (no darts for a while at the start of a leg): say so after the score.
      const onBrk = new Set<string>();
      await Promise.all(
        live.slice(0, 3).map(async (f: any) => {
          const m = lv.get(String(f.fixtureID));
          if (m?.status !== 'live') return;
          if (onBreak(await currentLeg(id!, m).catch(() => null))) onBrk.add(String(f.fixtureID));
        }),
      );
      // Upcoming: "A v B" then the start time in its own pill, so a time never reads as a score.
      const startPill = (f: any) => {
        const t = ukTime(f.startTime, f.startDate);
        return t ? `<time class="lb-t" aria-label="starts at ${esc(t)}">${esc(t.replace(/ (GMT|BST)$/, ''))}</time>` : '';
      };
      const chip = (f: any, kind: string) =>
        kind === 'next'
          ? `<a class="lb-m next" href="/match?id=${f.fixtureID}"><span>${esc(surname(f.participant1))}</span><i class="lb-v">v</i><span>${esc(surname(f.participant2))}</span>${startPill(f)}</a>`
          : `<a class="lb-m ${kind}" href="/match?id=${f.fixtureID}">${starred(f) ? '<i class="lb-fav" aria-label="You follow a player in this match">★</i>' : ''}<span>${esc(surname(f.participant1))}</span><b>${kind === 'now' && !/live|progress|result/i.test(f.status) ? 'v' : scoreHtml(f.participant1Score, f.participant2Score)}</b><span>${esc(surname(f.participant2))}</span>${onBrk.has(String(f.fixtureID)) ? '<i class="lb-brk">Break</i>' : ''}</a>`;
      let html = '';
      const ln = document.getElementById('livenav') as HTMLAnchorElement | null;
      if (ln) {
        if (ln.hidden !== !live.length) ln.hidden = !live.length;
        if (live.length) {
          const href = `/match?id=${live[0].fixtureID}`,
            label = `Live: ${surname(live[0].participant1)} v ${surname(live[0].participant2)}`;
          if (ln.getAttribute('href') !== href) ln.href = href;
          if (ln.getAttribute('aria-label') !== label) ln.setAttribute('aria-label', label);
        }
      }
      if (live.length)
        html = `<span class="lb-tag live">On now</span>${live
          .slice(0, 3)
          .map((f: any) => chip(f, 'now'))
          .join('')}${upcoming[0] ? `<span class="lb-sep">Next</span>${chip(upcoming[0], 'next')}` : ''}`;
      // Nothing live: just what's next today. Finished scores don't linger here.
      else if (upcoming.length) html = `<span class="lb-tag">Next</span>${chip(upcoming[0], 'next')}`;
      // The feeds answered (the schedule and the live scores): whatever they said, they're reachable.
      if (!liveDown()) lastOk = Date.now();
      showingLive = live.length > 0;
      if (!html) {
        if (!bar.hidden) bar.hidden = true;
        if (ln && !ln.hidden) ln.hidden = true;
        return;
      }
      // Patched so a score change updates that score only (no redraw of the whole bar).
      patch(inner, `<a class="lb-ev" href="/tournament/${id}">${esc(name)}</a>${html}`);
      if (bar.hidden) bar.hidden = false;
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
