// Site search (⌘K / Ctrl+K): a dialog over /search.json (players, events, news).
import { esc } from '../../lib/html.mjs';

let index: any[] | null = null;
const kind: Record<string, string> = { p: 'Player', e: 'Event', n: 'News' };
function openSearch() {
  const dlg = document.getElementById('search') as HTMLDialogElement;
  const q = document.getElementById('sq') as HTMLInputElement;
  if (!dlg.open) dlg.showModal();
  q.value = '';
  render('');
  q.focus();
  if (!index)
    fetch('/search.json')
      .then(r => r.json())
      .then(d => {
        index = d;
        render(q.value);
      });
}
function render(v: string) {
  const ul = document.getElementById('sr')!;
  const terms = v.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!index) {
    ul.innerHTML = '<li class="s-empty">Loading…</li>';
    return;
  }
  if (!terms.length) {
    ul.innerHTML = '<li class="s-empty">Try a player (“Littler”), an event (“Matchplay”) or a city.</li>';
    return;
  }
  const hits = index
    .filter(x => terms.every(t => x.k.includes(t)))
    .map(x => ({ x, r: 'pen'.indexOf(x.t) * 10 + (x.k.split(/\s+/).some((w: string) => w.startsWith(terms[0])) ? 0 : 5) }))
    .sort((a, b) => a.r - b.r)
    .map(({ x }) => x)
    .slice(0, 12);
  ul.innerHTML = hits.length
    ? hits
        .map(
          (x, i) =>
            `<li role="option" aria-selected="${i === 0}"><a href="${x.u}"><span class="s-k s-${x.t}">${kind[x.t]}</span><span class="s-t"><span class="s-n">${x.c ? `<img class="flag" src="/flags/${String(x.c).toLowerCase()}.svg" alt="" width="16" height="12"> ` : ''}${esc(x.n)}</span><span class="s-s">${esc(x.s)}</span></span></a></li>`,
        )
        .join('')
    : '<li class="s-empty">No matches.</li>';
}
document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-open-search]')) {
    e.preventDefault();
    openSearch();
  }
  const dlg = document.getElementById('search') as HTMLDialogElement;
  if (t === dlg || t.closest('[data-close-search]')) dlg.close();
  if (t.closest('#sr a')) dlg.close();
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openSearch();
  }
  const dlg = document.getElementById('search') as HTMLDialogElement;
  if (!dlg?.open) return;
  const items = [...document.querySelectorAll<HTMLElement>('#sr li[role=option]')];
  const cur = items.findIndex(li => li.getAttribute('aria-selected') === 'true');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = Math.max(0, Math.min(items.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1)));
    items.forEach((li, i) => li.setAttribute('aria-selected', String(i === n)));
    items[n]?.scrollIntoView({ block: 'nearest' });
  }
  if (e.key === 'Enter' && items[cur]) {
    e.preventDefault();
    items[cur].querySelector('a')!.click();
  }
});
document.addEventListener('input', e => {
  if ((e.target as HTMLElement).id === 'sq') render((e.target as HTMLInputElement).value);
});
