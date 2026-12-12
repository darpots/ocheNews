import { shortDate, ukClock, weekday } from '../../lib/format.mjs';
import { ukDate } from '../../lib/html.mjs';
import { avatarSrc, cutout } from '../../lib/images.mjs';
import { fetchTournament, isLiveNow, isPushing, liveDown, liveFor, LIVE_TICK, PUSH_TICK, unwatch, watchLive } from '../../lib/live-client.mjs';
import { idlePollDelay, pollLive } from '../../lib/live-poll.mjs';
import { liveScore, withSchedule } from '../../lib/pdc.mjs';

type Player = { firstName?: string; lastName: string };
type Fixture = {
  fixtureID: string | number;
  startDate: string;
  startTime?: string;
  scheduleOrder?: number;
  status: string;
  participant1: Player;
  participant2: Player;
  participant1Score?: number;
  participant2Score?: number;
};
type Stage = { stage?: { name: string }; numberOfSets?: number; fixtures?: Fixture[] };

const result = (status: string) => /result/i.test(status);
const live = (status: string) => /live|progress/i.test(status);
const startTime = (match: Fixture, today: string) =>
  [match.startDate !== today && `${weekday(match.startDate)} ${shortDate(match.startDate)}`, ukClock(match.startTime, true)?.toUpperCase()]
    .filter(Boolean)
    .join(' ');

function liveCard(card: HTMLElement) {
  const id = card.dataset.liveEvent!;
  const start = Date.parse(card.dataset.liveStart!);
  const segments = [...card.querySelectorAll('.ev-days__bar > span')];
  const dayLabel = card.querySelector<HTMLElement>('[data-live-day]')!;
  const panel = card.querySelector<HTMLElement>('[data-live-panel]')!;
  const round = card.querySelector<HTMLElement>('[data-live-round]')!;
  const number = panel.querySelector<HTMLElement>('[data-match-number]')!;
  const status = panel.querySelector<HTMLElement>('[data-match-status]')!;
  const score = panel.querySelector<HTMLElement>('[data-match-score]')!;
  const centre = panel.querySelector<HTMLAnchorElement>('[data-match-centre]')!;
  const next = panel.querySelector<HTMLElement>('[data-match-next]')!;
  const players = [...panel.querySelectorAll<HTMLElement>('[data-match-player]')];
  let idle = 0;
  let stopped = false;
  let progressDate = '';
  const onPush = () => poll.refresh();
  const poll = pollLive(
    async () => {
      const today = ukDate();
      const progressDay = (Date.parse(today) - start) / 864e5 + 1;
      if (progressDate !== today && progressDay >= 1 && progressDay <= segments.length) {
        progressDate = today;
        dayLabel.textContent = `Day ${progressDay} of ${segments.length}`;
        segments.forEach((segment, index) => {
          segment.classList.toggle('is-done', index + 1 < progressDay);
          segment.classList.toggle('is-today', index + 1 === progressDay);
        });
      }
      const feed = await fetchTournament(id);
      const stages: Stage[] = feed.data.attributes.stages ?? [];
      const fixtures = stages
        .flatMap(stage =>
          (stage.fixtures ?? []).map(fixture => withSchedule(id, { ...fixture, round: stage.stage?.name, sets: (stage.numberOfSets ?? 0) > 1 })),
        )
        .sort(
          (a, b) =>
            a.startDate?.localeCompare(b.startDate) || (a.startTime ?? '').localeCompare(b.startTime ?? '') || (a.scheduleOrder ?? 0) - (b.scheduleOrder ?? 0),
        );
      const todays = fixtures.filter(f => f.startDate === today);
      const known = fixtures.filter(
        f => f.fixtureID && f.participant1?.lastName && f.participant2?.lastName && !/to be confirmed/i.test(f.participant1.lastName + f.participant2.lastName),
      );
      idle = idlePollDelay(
        known.map(f => ({
          date: f.startDate,
          time: f.startTime,
          status: result(f.status) ? 'result' : live(f.status) || isLiveNow(f.fixtureID) ? 'live' : 'upcoming',
        })),
      );
      const batch = await liveFor(id, idle ? [] : known.filter(f => f.startDate === today && !result(f.status)).map(f => String(f.fixtureID)));
      if (stopped) return;
      const pending = known.filter(f => f.startDate >= today && !result(f.status) && batch.get(String(f.fixtureID))?.status !== 'result');
      const playing = pending.find(f => f.startDate === today && (live(f.status) || batch.get(String(f.fixtureID))?.status === 'live'));
      const upcoming = pending.filter(f => f.startDate !== today || (!live(f.status) && batch.get(String(f.fixtureID))?.status !== 'live'));
      const match = playing ?? upcoming[0];
      const todayRound = (match?.startDate === today && match.round) || todays.find(f => f.round)?.round;
      round.textContent = todayRound ? ` · ${todayRound}` : '';
      panel.hidden = !match;
      if (playing) void watchLive(id, [String(playing.fixtureID)], onPush);
      else unwatch(onPush);
      if (!match) return !liveDown(batch);

      const day = fixtures.filter(f => f.startDate === match.startDate);
      number.textContent = `Match ${day.indexOf(match) + 1} of ${day.length}`;
      status.textContent = playing ? 'Live' : startTime(match, today) || 'Upcoming';
      panel.toggleAttribute('data-playing', !!playing);
      [match.participant1, match.participant2].forEach((player, index) => {
        const name = [player.firstName, player.lastName].filter(Boolean).join(' ');
        const src = cutout(name, 'pdc')?.src ?? avatarSrc(name);
        const slot = players[index];
        const image = slot.querySelector('img');
        if (src && image?.getAttribute('src') !== src) {
          image?.remove();
          const portrait = new Image(80, 80);
          portrait.alt = '';
          portrait.src = src;
          slot.prepend(portrait);
        } else if (!src) image?.remove();
        slot.querySelector('b')!.textContent = player.lastName;
      });
      const scores = batch.get(String(match.fixtureID));
      const [a, b] = scores?.status === 'live' ? liveScore(scores, match.sets) : [match.participant1Score, match.participant2Score];
      score.hidden = !playing || a == null || b == null;
      score.querySelector('b')!.textContent = score.hidden ? '' : `${a}–${b}`;
      score.querySelector('small')!.textContent = match.sets ? 'sets' : 'legs';
      centre.href = `/match?id=${encodeURIComponent(match.fixtureID)}`;
      const following = upcoming[playing ? 0 : 1];
      const followingTime = following && startTime(following, today);
      next.hidden = !following;
      next.textContent = following
        ? `Next: ${following.participant1.lastName} v ${following.participant2.lastName}${followingTime ? `, ${followingTime}` : ''}`
        : '';
      return !liveDown(batch);
    },
    () => idle || (isPushing() ? PUSH_TICK : LIVE_TICK),
  );
  return () => {
    stopped = true;
    poll.stop();
    unwatch(onPush);
  };
}

export function startCalendarLive() {
  const stop = [...document.querySelectorAll<HTMLElement>('[data-live-event]')].map(liveCard);
  if (stop.length) document.addEventListener('astro:before-swap', () => stop.forEach(cleanup => cleanup()), { once: true });
}
