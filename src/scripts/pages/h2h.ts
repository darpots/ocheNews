// Browser script for /h2h (moved out of the page so it can be checked and tested on its own).
import { fetchH2H, renderH2H } from '../../lib/h2h.mjs';
import { renderComparison, type ComparisonPlayer } from '../../lib/h2h-comparison';
import { surnameOf } from '../../lib/pdc.mjs';
import { emptyHtml, errorHtml, setBusy, skelHtml } from '../site/states';

function leadSummary(games: { w: number }[], nameA: string, nameB: string) {
  if (!games.length) return `${nameA} and ${nameB} have not met in PDC events.`;
  const wA = games.filter(g => g.w === 0).length;
  const wB = games.filter(g => g.w === 1).length;
  const draws = games.length - wA - wB;
  const drawn = draws ? ` (${draws} drawn)` : '';
  const tail = games.length > 6 ? ' · last 6 below' : '';
  const noun = `meeting${games.length === 1 ? '' : 's'}`;
  if (wA > wB) return `${nameA} leads ${nameB} ${wA}–${wB}${drawn} in ${games.length} ${noun}${tail}.`;
  if (wB > wA) return `${nameB} leads ${nameA} ${wB}–${wA}${drawn} in ${games.length} ${noun}${tail}.`;
  return `${nameA} and ${nameB} are level ${wA}–${wB}${drawn} in ${games.length} ${noun}${tail}.`;
}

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
      const snA = surnameOf({ name: a.name }) || a.name;
      const snB = surnameOf({ name: b.name }) || b.name;
      setBusy(meet, false);
      summary.textContent = leadSummary(games, snA, snB);
      list.innerHTML = renderH2H(games, [snA, snB]);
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
