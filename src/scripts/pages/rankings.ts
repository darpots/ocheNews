// Browser script for /rankings (moved out of the page so it can be checked and tested on its own).
import { API, normaliseRankings, liveRaceWith } from '../../lib/pdc.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import { money } from '../../lib/format.mjs';
import { esc, ukDate } from '../../lib/html.mjs';

function init() {
  if (!document.querySelector('.table')) return;

  // Search
  const q = document.getElementById('q') as HTMLInputElement;
  q.addEventListener('input', () => {
    const v = q.value.trim().toLowerCase();
    document.querySelectorAll<HTMLElement>('.table .tr[data-search]').forEach(r => r.classList.toggle('nomatch', !!v && !r.dataset.search!.includes(v)));
  });

  // ---- Official list, refreshed from the PDC feed, plus the live race ----
  const table = document.querySelector<HTMLElement>('.table')!;
  const rows = new Map([...table.querySelectorAll<HTMLElement>('.tr[data-search]')].map(r => [r.dataset.player!, r]));
  const asof = document.getElementById('asof')!;
  const modeBox = document.getElementById('mode')!;
  const note = document.getElementById('raceNote')!;
  let official: any[] = JSON.parse(document.getElementById('r-official')!.textContent!);
  let full: any[] = [];
  let race: any[] | null = null;
  let event: any = null;
  type Mode = 'live' | 'official' | 'elo';
  let mode: Mode = 'live' as Mode;
  const eloInfo = JSON.parse(document.getElementById('elo-data')!.textContent || 'null');
  let refreshedAt: string | null = null;
  const k = (n: number) => '£' + (n / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 }) + 'k';
  const keyOf = (p: any) => p.id;
  const asLive = (list: any[]) => list.map((p: any) => ({ ...p, live: p.pos, move: null, plus: 0, minus: 0 }));

  let painted = false;
  const paint = () => {
    // Figures that change get a short 'bump', but not on the first paint (nothing changed for the reader).
    const bumps: HTMLElement[] = [];
    const isElo = mode === 'elo' && !!eloInfo?.players?.length;
    const live = mode === 'live' && race;
    const onlyEv = (document.getElementById('onlyevcb') as HTMLInputElement)?.checked;
    const list = isElo ? eloInfo.players : live ? race!.filter((p: any) => !onlyEv || p.round) : official;
    table.classList.toggle('m-elo', isElo);
    table.classList.toggle('has-exp', !!live && race!.some((p: any) => p.minus));
    note.classList.toggle('is-elo', isElo);
    if (!list.length) return;
    // Cells are patched and rows only moved when the order changes, so a refresh
    // during an event updates the figures that changed and nothing else.
    const order: HTMLElement[] = [];
    const seen = new Set<HTMLElement>();
    for (const p of list) {
      const r = rows.get(keyOf(p));
      if (!r || seen.has(r)) continue;
      seen.add(r);
      if (isElo) {
        // Elo: position and the move since the latest event began; the rating is in the row already.
        patch(
          r.querySelector('.pos'),
          `<b>${p.pos}</b>${p.move ? `<i class="${p.move > 0 ? 'up' : 'down'}" title="${p.move > 0 ? 'Up' : 'Down'} ${Math.abs(p.move)} since the ${esc(eloInfo.latest || 'latest event')} began">${p.move > 0 ? '▲' : '▼'}${Math.abs(p.move)}</i>` : ''}`,
        );
        order.push(r);
        continue;
      }
      const pos = live ? p.live : p.pos;
      const move = live ? p.move : Number(r.querySelector<HTMLElement>('.pos')!.dataset.move) || 0;
      if (p.pos) r.querySelector<HTMLElement>('.pos')!.dataset.pos = String(p.pos);
      patch(
        r.querySelector('.pos'),
        `<b>${pos}</b>${move ? `<i class="${move > 0 ? 'up' : 'down'}" title="${move > 0 ? 'Up' : 'Down'} ${Math.abs(move)}${live ? ' on the official list' : ''}">${move > 0 ? '▲' : '▼'}${Math.abs(move)}</i>` : ''}`,
      );
      const m = r.querySelector<HTMLElement>('[data-money]')!;
      if (Number(m.dataset.money) !== p.money) {
        m.textContent = money(p.money);
        m.dataset.money = String(p.money);
        if (painted) bumps.push(m);
      }
      const d = r.querySelector<HTMLElement>('.delta')!;
      // Money won (▲) and money expiring (▼) as chips beside the total; the round reached below.
      let html = '',
        netHtml = '';
      if (live && (p.plus || p.minus)) {
        const ev = (p.expiring || []).map((e: any) => `${k(e.amount)} ${e.name}`).join(', ');
        // Progress in the event (event named on hover).
        const evName = event.name.replace(/^\d{4}\s+/, '');
        const round = p.round ? (/^(group|league)/i.test(p.round) ? 'Group stage' : p.round) : '';
        // Short round names for phones: "Quarter-Final" -> "QF", "Last 16" -> "L16".
        const abbr = (r: string) =>
          r
            .replace(/quarter-?final/i, 'QF')
            .replace(/semi-?final/i, 'SF')
            .replace(/^final$/i, 'Final')
            .replace(/^last (\d+)$/i, 'L$1')
            .replace(/^group stage$/i, 'Groups');
        const chip = round
          ? `<span class="stage-chip tip ${p.alive === false ? 'out' : 'in'}" data-tip="${esc(`${evName}\n${p.alive === false ? `Knocked out · ${round}` : `Still in · ${round}`}`)}">${p.alive === false ? `Out<span class="rnd"> · ${esc(round)}</span>` : `<span class="full">${esc(round)}</span><span class="abbr">${esc(abbr(round))}</span>`}</span>`
          : '';
        // Fixed slots (won · expiring) so the chips line up from row to row.
        const won = p.plus ? `<span class="net up" title="${esc(`Won ${k(p.plus)} at the ${evName}`)}">▲ ${k(p.plus)}</span>` : '<span></span>';
        const exp = p.minus
          ? `<span class="net down tip" data-tip="${esc(`Expiring:\n${(p.expiring || []).map((e: any) => `${k(e.amount)} · ${e.name}`).join('\n')}`)}" aria-label="${esc(`Expiring: ${ev}`)}">▼ ${k(p.minus)}${p.estimated ? '*' : ''}</span>`
          : '<span></span>';
        netHtml = won + exp;
        html = chip;
      }
      if (d.hidden !== !html) d.hidden = !html;
      patch(d, html);
      patch(r.querySelector<HTMLElement>('.netslot'), netHtml);
      order.push(r);
    }
    // Anyone not in this view's list is hidden.
    rows.forEach(r => {
      if (r.hidden !== !seen.has(r)) r.hidden = !seen.has(r);
      if (!seen.has(r)) order.push(r);
    });
    // Move only the rows that are out of place (none, on most refreshes).
    let prev: Element = table.querySelector('.th')!;
    for (const r of order) {
      if (prev.nextElementSibling !== r) prev.after(r);
      prev = r;
    }
    // Restart the bump on every changed figure with a single layout (not one per row).
    if (bumps.length) {
      bumps.forEach(m => m.classList.remove('bump'));
      void table.offsetWidth;
      bumps.forEach(m => m.classList.add('bump'));
    }
    painted = true;
    if (note.hidden !== !(live || isElo)) note.hidden = !(live || isElo); // the note is patched, so an open "How it works" stays open
    setText(document.getElementById('lastcol'), isElo ? 'Form rating' : 'Prize money');
    // In the live race the round chips and money won sit in the last column: label them.
    const evcol = document.getElementById('evcol')!;
    if (evcol.hidden !== !(live && event)) evcol.hidden = !(live && event);
    if (live && event) evcol.title = `Round reached and prize money won at the ${event.name.replace(/^\d{4}(\/\d{2})?\s+/, '')}`;
    document.getElementById('onlyev')!.classList.toggle('off', mode !== 'live');
    if (isElo) {
      const d = (x: string) => new Date(x + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      patch(
        note,
        `<span class="elo-tag">Form</span> Ratings from every match from <b>${d(eloInfo.from)}</b> to <b>${d(eloInfo.to)}</b>: ${eloInfo.matches.toLocaleString('en-GB')} matches across ${eloInfo.events} events, floor Players Championships included.${eloInfo.latest ? ` Movement since the <b>${esc(eloInfo.latest)}</b> began.` : ''} <details class="how"><summary>How the form ratings work</summary>Form ratings use the Elo system. Every player starts on 1500. After each match the winner takes points from the loser: more for beating a stronger player, fewer for beating a weaker one (up to ${eloInfo.k} a match). A win is a win, whatever the score, and every match counts the same, from a floor event to a World Championship final. Counted: the World Championship and the other ranking majors, Players Championships, European Tour, World Series and Premier League (not qualifiers, the World Cup's pairs or the Challenge and Development Tours). Only the last 12 months show in each record; the 12 months before set each player's starting rating. Players need ${eloInfo.min} matches in the 12 months to be listed. Updated daily, so ratings move during events.</details>`,
      );
    } else if (live && !event) {
      patch(
        note,
        `<span class="live-dot">Live</span> No ranking event is being played right now, so the Live Order of Merit matches the official list. It starts moving on the first day of the next ranking event.`,
      );
    } else if (live) {
      const drops: string[] = found?.dropNames || [];
      const list = drops.length ? drops.map(d => `<b>${esc(d)}</b>`).join(' and ') : 'events from two years ago';
      const evName = esc(event.name.replace(/^\d{4}(\/\d{2})?\s+/, ''));
      const earlier: string[] = (found?.settledNames || []).filter((n: string) => n !== event.name);
      const when = (d: string) =>
        new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
      const stamp = refreshedAt ? `updated ${when(refreshedAt)}` : found?.updatedAt ? `updated ${when(found.updatedAt)}` : '';
      const lead = event.live
        ? `Projected standings after the <b>${evName}</b>${stamp ? `, ${stamp}` : ''}`
        : `Projected standings including the <b>${evName}</b>, which the PDC has not added to the official list yet${stamp ? ` (${stamp})` : ''}`;
      const also = earlier.length ? ` Also includes ${earlier.map(n => `<b>${esc(n)}</b>`).join(' and ')}, not in the official list yet.` : '';
      patch(
        note,
        `<span class="live-dot">Live</span> ${lead}.${also} <details class="how"><summary>How the Live Order of Merit works</summary>The PDC drops prize money 104 weeks after it was won, so money from the ${list} is <span class="minus">▼ expiring</span>, and money players have guaranteed since the official list was last published counts as <span class="plus">▲ won</span>. Money a player earned before losing their Tour Card is not in their total, so it isn't taken off again. The red or green chip shows each player's net change (hover “expiring” to see which events); the volt chip shows how far they've got in the ${evName}. Positions settle when the PDC publishes the official list.</details>`,
      );
    }
    setText(
      asof,
      isElo
        ? `${eloInfo.players.length} players · ${eloInfo.min}+ matches`
        : live && event
          ? `Movement shown against the official list`
          : `${official.length} ranked players · official PDC list`,
    );
  };

  document.getElementById('onlyevcb')!.addEventListener('change', () => {
    if (mode !== 'live') return;
    table.classList.add('shuffle');
    setTimeout(() => table.classList.remove('shuffle'), 500);
    paint();
  });
  // Each view has its own link (/rankings#official, #live, #form), used by the menus.
  const HASH: Record<string, Mode> = { official: 'official', live: 'live', form: 'elo' };
  const hashFor = (m: Mode) => (m === 'elo' ? 'form' : m);
  const setMode = (m: Mode, animate = true) => {
    mode = m;
    modeBox.querySelectorAll<HTMLElement>('[data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === m)));
    if (animate) {
      table.classList.add('shuffle');
      setTimeout(() => table.classList.remove('shuffle'), 500);
    }
  };
  const fromHash = HASH[location.hash.slice(1)];
  if (fromHash) setMode(fromHash, false);
  modeBox.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-mode]');
    if (!b) return;
    setMode(b.dataset.mode as Mode);
    history.replaceState(history.state, '', `#${hashFor(mode)}`);
    paint();
  });
  // A menu link to another view of this page while it is open.
  const onHash = () => {
    const m = HASH[location.hash.slice(1)];
    if (!m || m === mode || !document.querySelector('.table')) return;
    setMode(m);
    paint();
  };
  window.addEventListener('hashchange', onHash);
  document.addEventListener('astro:before-swap', () => window.removeEventListener('hashchange', onHash), { once: true });

  const json = (u: string) => fetch(u).then(r => (r.ok ? r.json() : null));
  const todayLdn = ukDate();
  // Live race: the daily snapshot saved with the site, shown at once.
  const cache = JSON.parse(document.getElementById('lr-data')!.textContent || 'null');
  // The job lists the events played since the official list was published; ignore it if it has stopped updating.
  const fresh = cache?.updatedAt && Date.now() - Date.parse(cache.updatedAt) < 36 * 3600e3;
  const found: any = cache?.event && fresh && cache.event.startDate <= todayLdn ? cache : null;
  if (found) {
    event = found.event;
    document.getElementById('onlyev-label')!.textContent = `In the ${found.event.name.replace(/^\d{4}\s+/, '').replace(/ of Darts$/, '')} only`;
    race = found.race;
  } else {
    // No ranking event being played: the live race is the official list as it stands.
    race = asLive(official);
    // Nothing to follow live, so open on the official list (unless a link asked for a view).
    if (!fromHash) setMode('official', false);
  }
  modeBox.hidden = false;
  document.getElementById('onlyev')!.hidden = !found;
  paint();
  // While the event is being played, recompute the race from the PDC feed every two minutes.
  async function refreshRace() {
    if (!found?.event.live || !document.querySelector('.table')) return;
    // Only when this is the official list the race was worked out against.
    if (official.reduce((n: number, p: any) => n + p.money, 0) !== found.officialTotal) return;
    const body = await json(API.tournaments + found.event.id).catch(() => null);
    if (!body?.data?.attributes) return;
    race = liveRaceWith(official, body.data.attributes, found.expiring, found.settled).filter((p: any) => p.live <= 150);
    refreshedAt = new Date().toISOString();
    if (mode === 'live') paint();
  }
  if (found?.event.live && found.event.endDate >= todayLdn) {
    const timer = setInterval(() => {
      if (!document.querySelector('.table')) clearInterval(timer);
      else refreshRace();
    }, 120_000);
    document.addEventListener('astro:before-swap', () => clearInterval(timer), { once: true });
  }
  // The official list itself is refreshed quietly in the background.
  json(`${API.rankings}2YEAR?page.size=500`)
    .then(body => {
      if (!body || !document.querySelector('.table')) return;
      full = normaliseRankings(body);
      official = full;
      if (!found) race = asLive(official);
      if (mode === 'official' || !found) paint();
      if (found?.event.live) refreshRace();
    })
    .catch(() => {});
}
document.addEventListener('astro:page-load', init);
