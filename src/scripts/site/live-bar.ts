import { liveScore, withSchedule } from '../../lib/pdc.mjs';
import { notifyLive, liveNotificationsEnabled } from '../../lib/follow.mjs';
import { fetchTournament, liveFor, liveDown, isLiveNow, watchLive, unwatch, isPushing, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { idlePollDelay, pollLive } from '../../lib/live-poll.mjs';
import { ukDate } from '../../lib/html.mjs';
import { ukHHMM } from '../../lib/format.mjs';

export function startLiveBar() {
  const bar = document.getElementById('livebar');
  if (!bar) return;
  const { id, start = '', end = '', name = '' } = bar.dataset;
  const today = () => ukDate();
  if (!id || !(start <= today() && end >= today())) return;
  const displaysLive = !!document.querySelector('[data-ds-live], [data-ds-line]');
  const surname = (p: any) => p?.lastName || '';
  let feed: any;
  let list: any[] = [];
  const idleDelay = () =>
    idlePollDelay(
      list.map(f => ({
        date: f.startDate,
        time: f.startTime,
        status: /result/i.test(f.status) ? 'result' : /live|progress/i.test(f.status) || isLiveNow(f.fixtureID) ? 'live' : 'upcoming',
      })),
    );
  const onPush = () => poll.refresh();
  const poll = pollLive(
    async () => {
      if (!displaysLive && !liveNotificationsEnabled()) return;
      const fresh = await fetchTournament(id);
      if (fresh !== feed) {
        list = (fresh.data.attributes.stages || [])
          .flatMap((s: any) => (s.fixtures || []).map((f: any) => withSchedule(id, { ...f, stage: s.stage?.name, sets: (s.numberOfSets || 0) > 1 })))
          .filter(
            (f: any) => f.participant1?.lastName && f.participant2?.lastName && !/to be confirmed/i.test(f.participant1.lastName + f.participant2.lastName),
          );
        feed = fresh;
      }
      const d = today();
      // Live scores laid over the schedule (the official result wins once it's in).
      const idle = idleDelay() > 0;
      if (idle) unwatch(onPush);
      const lv = await liveFor(id!, idle ? [] : list.filter((f: any) => f.startDate === d && !/result/i.test(f.status)).map((f: any) => String(f.fixtureID)));
      const fx = list.map((f: any) => {
        const m = lv.get(String(f.fixtureID));
        if (!m || m.status === 'upcoming' || /result/i.test(f.status)) return f;
        const [s1, s2] = liveScore(m, f.sets);
        return { ...f, participant1Score: s1, participant2Score: s2, status: m.status === 'live' ? 'Live' : 'Result' };
      });
      // The public feed only updates when a match finishes, so a match counts as
      // "on now" once its start time has passed and it has no result yet.
      const nowLdn = ukHHMM();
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
      if (!displaysLive) return !liveDown(lv);
      const inPlay = live.filter(f => f.fixtureID && /live|progress/i.test(f.status)).map(f => String(f.fixtureID));
      if (inPlay.length) void watchLive(id, inPlay, onPush);
      const showingLive = live.length > 0;
      document.querySelectorAll<HTMLElement>(`[data-ds-live="${id}"]`).forEach(pill => {
        if (pill.hidden === showingLive) pill.hidden = !showingLive;
      });
      const centre = document.querySelector<HTMLAnchorElement>(`[data-ds-centre="${id}"]`);
      if (centre) {
        const matchId = inPlay[0] ?? pending.find(f => f.fixtureID)?.fixtureID;
        if (matchId) {
          const href = `/match?id=${encodeURIComponent(matchId)}`;
          if (centre.getAttribute('href') !== href) centre.href = href;
        }
        centre.hidden = !matchId;
      }
      // And its line ("3 of 4 played"), which the build fixed: count today's matches from the feed.
      const todays = fx.filter((f: any) => f.startDate === d);
      if (todays.length) {
        const done = todays.filter((f: any) => /result/i.test(f.status)).length;
        const on = todays.some((f: any) => /live|progress/i.test(f.status));
        const n = `${todays.length} match${todays.length === 1 ? '' : 'es'}`;
        const head = on ? `Match ${Math.min(done + 1, todays.length)} of ${todays.length} on now` : done ? `${done} of ${n} played` : '';
        document.querySelectorAll<HTMLElement>(`[data-ds-line="${id}"]`).forEach(el => {
          const over = !on && done === todays.length && el.dataset.after;
          const text = over ? el.dataset.after! : head ? `${head}${el.dataset.rest}` : '';
          if (text && el.textContent !== text) el.textContent = text;
        });
      }
      return !liveDown(lv);
    },
    () => idleDelay() || (!displaysLive ? 60_000 : isPushing() ? PUSH_TICK : LIVE_TICK),
  );
  return () => {
    poll.stop();
    unwatch(onPush);
  };
}
