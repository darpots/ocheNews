// Browser script for /h2h (moved out of the page so it can be checked and tested on its own).
import { fetchH2H, h2hSummary, renderH2H } from '../../lib/h2h.mjs';
import { esc } from '../../lib/html.mjs';
function init() {
  const form = document.getElementById('h-form') as HTMLFormElement | null;
  if (!form) return;
  const players: any[] = JSON.parse(document.getElementById('h-data')!.textContent!);
  const byName = (v: string) => players.find(p => p.name.toLowerCase() === v.trim().toLowerCase());
  const bySlug = (v: string | null) => players.find(p => p.slug === v);
  const ia = document.getElementById('h-a') as HTMLInputElement,
    ib = document.getElementById('h-b') as HTMLInputElement;
  const out = document.getElementById('h-out')!;
  async function show(a: any, b: any) {
    history.replaceState(null, '', `/h2h?a=${a.slug}&b=${b.slug}`);
    const rows: [string, (p: any) => number | null, (n: number) => string, boolean][] = [
      ['World ranking', p => p.pos, n => `#${n}`, false],
      ['3-dart average', p => p.avg, n => n.toFixed(2), true],
      ['First-9 average', p => p.f9, n => n.toFixed(2), true],
      ['180s', p => p.t80, n => String(n), true],
      ['Checkout %', p => p.co, n => `${n.toFixed(1)}%`, true],
      ['Best checkout', p => p.hi, n => String(n), true],
      ['Titles', p => p.titles, n => String(n), true],
      ['Win rate', p => (p.won + p.lost ? (p.won / (p.won + p.lost)) * 100 : null), n => `${n.toFixed(0)}%`, true],
      ['Career nine-darters', p => p.nine, n => String(n), true],
    ];
    const pic = (p: any) => (p.cut ? `<img src="${esc(p.cut)}" alt="">` : '');
    out.innerHTML = `<div class="duel">
        <a class="who l" href="/players/${esc(a.slug)}">${pic(a)}<b class="poster">${esc(a.name)}</b><span>${esc(a.country)} · World #${a.pos}</span></a>
        <a class="who r" href="/players/${esc(b.slug)}">${pic(b)}<b class="poster">${esc(b.name)}</b><span>${esc(b.country)} · World #${b.pos}</span></a>
      </div>
      <div class="cmp tile tile-card"><h2 class="lbl">Last 12 months</h2>${rows
        .map(([label, f, fmt, high]) => {
          const x = f(a),
            y = f(b);
          const better = x == null || y == null || x === y ? -1 : (high ? x > y : x < y) ? 0 : 1;
          return `<div class="row"><b class="${better === 0 ? 'win' : ''}">${x == null ? '–' : fmt(x)}</b><span>${label}</span><b class="${better === 1 ? 'win' : ''}">${y == null ? '–' : fmt(y)}</b></div>`;
        })
        .join('')}</div>
      <div class="tile tile-card meet"><h2 class="lbl">Every meeting</h2><p class="muted" id="h-sum">Loading…</p><div class="h2h" id="h-list"></div></div>`;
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
      out.innerHTML = '<p class="muted">Pick two different players from the list.</p>';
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
