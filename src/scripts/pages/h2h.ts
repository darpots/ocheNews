// Browser script for /h2h (moved out of the page so it can be checked and tested on its own).
import { fetchH2H, h2hSummary, renderH2H } from '../../lib/h2h.mjs';
import { renderComparison, type ComparisonPlayer } from '../../lib/h2h-comparison';

function init() {
  const form = document.getElementById('h-form') as HTMLFormElement | null;
  if (!form) return;
  const players: ComparisonPlayer[] = JSON.parse(document.getElementById('h-data')!.textContent!);
  const byName = (v: string) => players.find(p => p.name.toLowerCase() === v.trim().toLowerCase());
  const bySlug = (v: string | null) => players.find(p => p.slug === v);
  const ia = document.getElementById('h-a') as HTMLInputElement;
  const ib = document.getElementById('h-b') as HTMLInputElement;
  const out = document.getElementById('h-out')!;
  let comparison = 0;

  async function show(a: ComparisonPlayer, b: ComparisonPlayer, render = true) {
    const current = ++comparison;
    if (render) out.innerHTML = renderComparison(a, b);
    const summary = out.querySelector('#h-sum')!;
    const list = out.querySelector('#h-list')!;
    try {
      const games = await fetchH2H(a.id, b.id);
      if (current !== comparison) return;
      const sn = (p: ComparisonPlayer) => p.name.split(' ').slice(1).join(' ') || p.name;
      summary.textContent = h2hSummary(games, 'meeting') || '';
      list.innerHTML = renderH2H(games, [sn(a), sn(b)]);
    } catch {
      summary.textContent = 'The head-to-head record could not be loaded just now.';
    }
  }

  form.onsubmit = e => {
    e.preventDefault();
    const a = byName(ia.value),
      b = byName(ib.value);
    if (!a || !b || a === b) {
      comparison++;
      out.innerHTML = '<p class="empty">Pick two different players from the list.</p>';
      return;
    }
    history.replaceState(null, '', `/h2h?a=${encodeURIComponent(a.slug)}&b=${encodeURIComponent(b.slug)}`);
    show(a, b);
  };
  const q = new URLSearchParams(location.search);
  const a = bySlug(q.get('a')) || players[0],
    b = bySlug(q.get('b')) || players[1];
  ia.value = a.name;
  ib.value = b.name;
  show(a, b, a !== players[0] || b !== players[1]);
}
document.addEventListener('astro:page-load', init);
