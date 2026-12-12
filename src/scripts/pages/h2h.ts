// Browser script for /h2h (moved out of the page so it can be checked and tested on its own).
import { fetchH2H, h2hSummary, renderH2H } from '../../lib/h2h.mjs';
import { renderComparison, type ComparisonPlayer } from '../../lib/h2h-comparison';
import { emptyHtml, errorHtml, setBusy, skelHtml } from '../site/states';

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
  let lastPair: [ComparisonPlayer, ComparisonPlayer] | null = null;

  async function show(a: ComparisonPlayer, b: ComparisonPlayer, render = true) {
    const current = ++comparison;
    lastPair = [a, b];
    if (render) out.innerHTML = renderComparison(a, b);
    const meet = out.querySelector('#h-meet');
    const summary = out.querySelector('#h-sum')!;
    const list = out.querySelector('#h-list')!;
    setBusy(meet, true);
    if (!render) {
      summary.textContent = '';
      list.innerHTML = skelHtml('Loading head-to-head meetings', 'h2h', 3);
    }
    try {
      const games = await fetchH2H(a.id, b.id);
      if (current !== comparison) return;
      const sn = (p: ComparisonPlayer) => p.name.split(' ').slice(1).join(' ') || p.name;
      setBusy(meet, false);
      summary.textContent = h2hSummary(games, 'meeting') || '';
      list.innerHTML = renderH2H(games, [sn(a), sn(b)]);
    } catch {
      if (current !== comparison) return;
      setBusy(meet, false);
      summary.textContent = '';
      list.innerHTML = errorHtml('Could not load head-to-head meetings. Check your connection and try again.', { retryId: 'h-retry' });
    }
  }

  out.onclick = e => {
    if ((e.target as HTMLElement).closest('#h-retry') && lastPair) {
      void show(lastPair[0], lastPair[1], false);
    }
  };

  form.onsubmit = e => {
    e.preventDefault();
    const a = byName(ia.value),
      b = byName(ib.value);
    if (!a || !b || a === b) {
      comparison++;
      out.innerHTML = emptyHtml('Pick two different players from the list above to compare them.', { box: true });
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
