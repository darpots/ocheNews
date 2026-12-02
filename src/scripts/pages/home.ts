// Browser script for /index (moved out of the page so it can be checked and tested on its own).
import { normaliseTournament, applyLive, surnameOf } from '../../lib/pdc.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import { liveFor, watchLive, unwatch, isPushing, currentLeg, LIVE_TICK, PUSH_TICK } from '../../lib/live-client.mjs';
import { matchday, featureTile, nextTileInner } from '../../lib/feature.mjs';
import { watchWins, watch180, heldThrow } from '../../lib/leg-flash.mjs';
import { shortDate, scoreHtml } from '../../lib/format.mjs';
import { ukDate } from '../../lib/html.mjs';

let timer: number | undefined;
let holdTimer: number | undefined; // ends the hold on the throw after a 180
function init() {
  clearInterval(timer);
  const box = document.getElementById('feature');
  if (!box) return;
  const today = () => ukDate();
  const hhmm = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });

  // Countdown to the next event when nothing is on.
  const count = box.querySelector<HTMLElement>('[data-count]');
  if (count) {
    const target = Date.parse(count.dataset.count + 'T12:00:00Z');
    const tick = () => {
      const s = Math.max(0, (target - Date.now()) / 1000);
      const v: Record<string, number> = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60 };
      count.querySelectorAll<HTMLElement>('[data-u]').forEach(el => setText(el, String(v[el.dataset.u!]).padStart(2, '0')));
    };
    tick();
    timer = window.setInterval(tick, 30_000);
  }

  // While the event is on: the schedule is re-read every 30 seconds and the
  // live score and averages every few seconds; tiles redraw only on change.
  if (box.dataset.on) {
    let base: any = null,
      baseAt = 0,
      lastRun = 0;
    // Patched in place: only the scores or rows that changed are touched.
    const draw = (el: HTMLElement, html: string) => patch(el, html);
    const refresh = async () => {
      if (document.hidden) return;
      lastRun = Date.now();
      try {
        if (!base || Date.now() - baseAt > 28_000) {
          base = normaliseTournament(
            await (await fetch(`https://tournaments.darts.web.gc.pdcservices.co.uk/v2/${box.dataset.id}`, { cache: 'no-store' })).json(),
          );
          baseAt = Date.now();
        }
        const ids = base.stages
          .flatMap((s: any) => s.fixtures)
          .filter((f: any) => f.date === today())
          .map((f: any) => f.id);
        const lv = await liveFor(box.dataset.id!, ids);
        const t = applyLive(structuredClone(base), lv);
        const md = matchday(t, today(), hhmm());
        // Matches under way: have PDC push every change to us.
        const inPlay = [md.now, ...md.also].filter(Boolean).map((f: any) => f.id);
        if (inPlay.length) watchLive(box.dataset.id!, inPlay, refresh);
        const pick = md.now ? [md.now, 'now'] : md.next ? [md.next, 'next'] : md.results[0] ? [md.results[0], 'result'] : null;
        // The leg in play: what each player needs.
        if (md.now?.status === 'live') (md.now as any).legNow = await currentLeg(box.dataset.id!, lv.get(String(md.now.id))).catch(() => null);
        // "Leg · name" flash when a leg or set is won in the featured match.
        if (md.now?.status === 'live')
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
          watch180(md.now.id, l.set, l.leg, l.visits, [surnameOf(md.now.p1), surnameOf(md.now.p2)], ['.feature .ft-big.l', '.feature .ft-big.r']);
          // After a 180 the throw stays with whoever hit it until the sticker has gone.
          const hold = heldThrow(md.now.id);
          clearTimeout(holdTimer);
          if (hold) {
            l.throwing = hold.k;
            l.holdK = hold.k;
            holdTimer = window.setTimeout(refresh, hold.left + 50);
          }
        }
        if (pick) draw(box, featureTile(pick[0] as any, pick[1] as string, box.dataset.name!, pick[1] === 'now' ? md.also : []));
        const nu = document.getElementById('nextup') as HTMLAnchorElement | null;
        const after = md.todays.find(
          (f: any) =>
            f.status !== 'result' && f !== pick?.[0] && (!md.now || f !== md.now) && !md.also.includes(f) && f.time >= ((pick?.[0] as any)?.time || ''),
        );
        if (nu) {
          if (after) {
            patch(nu, nextTileInner(after, box.dataset.name!, pick ? { f: pick[0], mode: pick[1] } : null));
            if (nu.getAttribute('href') !== `/match?id=${after.id}`) nu.href = `/match?id=${after.id}`;
            if (nu.hidden) nu.hidden = false;
          } else if (!nu.hidden) nu.hidden = true;
        }
        const ol = document.getElementById('results');
        if (ol) {
          const list = md.results.slice(0, 6);
          // No results yet (or the feed lost them): no tile, rather than an empty one.
          const tile = document.getElementById('restile')!;
          if (tile.hidden !== !list.length) tile.hidden = !list.length;
          setText(document.getElementById('reshead'), md.results.some((f: any) => f.date === today()) ? 'Today’s results' : 'Latest results');
          const e = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
          draw(
            ol,
            list
              .map(
                (f: any) =>
                  `<li><a href="/match?id=${e(f.id)}"><span class="rd">${e(shortDate(f.date))}</span><span class="rn${f.winner === f.p1.id ? ' w' : ''}">${e(surnameOf(f.p1))}</span><span class="poster-num rs">${scoreHtml(f.s1, f.s2)}</span><span class="rn r${f.winner === f.p2.id ? ' w' : ''}">${e(surnameOf(f.p2))}</span></a></li>`,
              )
              .join(''),
          );
        }
      } catch {
        /* keep what we have */
      }
    };
    refresh();
    // Polls only when push isn't running; otherwise a slow safety check.
    timer = window.setInterval(() => {
      if (!isPushing() || Date.now() - lastRun > PUSH_TICK) refresh();
    }, LIVE_TICK);
    document.addEventListener('astro:before-swap', () => unwatch(refresh), { once: true });
  }
}
// Player spotlight: a different player on every visit (same list as the build's pick).
function spotlight() {
  const a = document.getElementById('spot') as HTMLAnchorElement | null;
  const list = JSON.parse(document.getElementById('spot-list')?.textContent || '[]');
  if (!a || list.length < 2) return;
  const p = list[Math.floor(Math.random() * list.length)];
  a.href = `/players/${p.slug}`;
  const img = a.querySelector('img')!;
  img.srcset = p.srcset;
  img.src = p.src;
  const set = (k: string, v: string) => {
    const el = a.querySelector(`[data-spot="${k}"]`);
    if (el) el.textContent = v;
  };
  set('pos', String(p.pos));
  set('first', p.name.split(' ')[0]);
  set('rest', p.name.split(' ').slice(1).join(' '));
  set('avg', p.avg);
}
document.addEventListener('astro:page-load', spotlight);
document.addEventListener('astro:page-load', init);
