// Browser script for /h2h (moved out of the page so it can be checked and tested on its own).
import { fetchH2H, h2hSummary, renderH2H } from '../../lib/h2h.mjs';
import { surnameOf } from '../../lib/pdc.mjs';
import { esc } from '../../lib/html.mjs';

function init() {
  const form = document.getElementById('h-form') as HTMLFormElement | null;
  if (!form) return;
  const players: any[] = JSON.parse(document.getElementById('h-data')!.textContent!);
  const byName = (v: string) => players.find(p => p.name.toLowerCase() === v.trim().toLowerCase());
  const bySlug = (v: string | null) => players.find(p => p.slug === v);
  const ia = document.getElementById('h-a') as HTMLInputElement;
  const ib = document.getElementById('h-b') as HTMLInputElement;
  const out = document.getElementById('h-out')!;
  const last = (n: string) => surnameOf({ name: n }) || n;
  const ini = (n: string) =>
    n
      .split(/\s+/)
      .map(w => w[0])
      .slice(0, 2)
      .join('');

  function side(p: any, k: number) {
    const fig = p.cut
      ? `<img class="duel__cut" src="${esc(p.cut)}" alt="" width="666" height="900">`
      : `<span class="duel__initials" aria-hidden="true">${esc(ini(p.name))}</span>`;
    return `<div class="duel__side duel__side--${k ? 'b' : 'a'}">
      <div class="duel__fig">${fig}</div>
      <a class="duel__name" href="/players/${esc(p.slug)}">${esc(last(p.name))}</a>
      <span class="duel__sub">${esc(p.country)} · World no. ${esc(p.pos)}</span>
    </div>`;
  }

  async function show(a: any, b: any) {
    history.replaceState(null, '', `/h2h?a=${a.slug}&b=${b.slug}`);
    const rows: [string, (p: any) => number | null, (n: number) => string][] = [
      ['World ranking', p => p.pos, n => `#${n}`],
      ['Average, last 12 months', p => p.avg, n => n.toFixed(2)],
      ['First 9', p => p.f9, n => n.toFixed(2)],
      ['180s', p => p.t80, n => String(n)],
      ['Checkout', p => p.co, n => `${n.toFixed(1)}%`],
      ['Best checkout', p => p.hi, n => String(n)],
      ['Titles', p => p.titles, n => String(n)],
      ['Win rate', p => (p.won + p.lost ? (p.won / (p.won + p.lost)) * 100 : null), n => `${n.toFixed(0)}%`],
      ['Career nine-darters', p => p.nine, n => String(n)],
    ];

    out.innerHTML = `<section class="stage on-stage h2h-stage" aria-label="${esc(a.name)} against ${esc(b.name)}">
        <div class="duel">
          ${side(a, 0)}
          ${side(b, 1)}
          <div class="duel__mid"><p class="mid__time num">v</p><span class="lbl">Last 12 months</span></div>
        </div>
        <div class="tape h2h-tape num" role="table" aria-label="Last 12 months">
          ${rows
            .map(([label, f, fmt]) => {
              const x = f(a),
                y = f(b);
              return `<div class="tape__row" role="row"><b role="cell">${x == null ? '–' : esc(fmt(x))}</b><span role="rowheader">${esc(label)}</span><b role="cell">${y == null ? '–' : esc(fmt(y))}</b></div>`;
            })
            .join('')}
        </div>
      </section>
      <section class="h2h-meet">
        <h2>Every meeting</h2>
        <p class="note" id="h-sum">Loading…</p>
        <div class="h2h" id="h-list"></div>
      </section>`;

    try {
      const games = await fetchH2H(a.id, b.id);
      const sn = (p: any) => p.name.split(' ').slice(1).join(' ') || p.name;
      document.getElementById('h-sum')!.textContent = h2hSummary(games, 'meeting') || '';
      document.getElementById('h-list')!.innerHTML = renderH2H(games, [sn(a), sn(b)]);
    } catch {
      document.getElementById('h-sum')!.textContent = 'The head-to-head record could not be loaded just now.';
    }
  }

  form.onsubmit = e => {
    e.preventDefault();
    const a = byName(ia.value),
      b = byName(ib.value);
    if (!a || !b || a === b) {
      out.innerHTML = '<p class="empty">Pick two different players from the list.</p>';
      return;
    }
    show(a, b);
  };
  const q = new URLSearchParams(location.search);
  const a = bySlug(q.get('a')) || players[0],
    b = bySlug(q.get('b')) || players[1];
  ia.value = a.name;
  ib.value = b.name;
  show(a, b);
}
document.addEventListener('astro:page-load', init);
