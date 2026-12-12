// Site search (⌘K / Ctrl+K): a dialog over /search.json (players, events, news).
import { esc } from '../../lib/html.mjs';
import { emptyHtml, errorHtml, setBusy, skelHtml } from './states';

let index: any[] | null = null;
let loading: Promise<void> | null = null;
let failed = false;
const kind: Record<string, string> = { p: 'Player', e: 'Event', n: 'News' };
function loadIndex() {
  if (index || loading) return;
  failed = false;
  loading = fetch('/search.json')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(d => {
      index = d;
      failed = false;
    })
    .catch(() => {
      failed = true;
    })
    .finally(() => {
      loading = null;
      const dlg = document.getElementById('search') as HTMLDialogElement | null;
      const q = document.getElementById('sq') as HTMLInputElement | null;
      if (dlg?.open && q) render(q.value);
    });
}
function openSearch() {
  const dlg = document.getElementById('search') as HTMLDialogElement;
  const q = document.getElementById('sq') as HTMLInputElement;
  if (!dlg.open) dlg.showModal();
  q.value = '';
  loadIndex();
  render('');
  q.focus();
}
// The input is a combobox over the results list: it says whether results are showing and which one Enter opens.
function current(i: number | null) {
  const q = document.getElementById('sq')!;
  if (i === null) q.removeAttribute('aria-activedescendant');
  else q.setAttribute('aria-activedescendant', `sr-${i}`);
}
function render(v: string) {
  const ul = document.getElementById('sr')!;
  const state = document.getElementById('sr-state');
  const sq = document.getElementById('sq')!;
  sq.setAttribute('aria-expanded', 'false');
  current(null);
  const showState = (html: string, busy = false) => {
    ul.innerHTML = '';
    ul.hidden = true;
    if (state) {
      state.hidden = false;
      setBusy(state, busy);
      state.innerHTML = html;
    }
  };
  const terms = v.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!index) {
    if (failed) {
      showState(errorHtml('Could not load search. Check your connection and try again.', { retryAttr: 'data-search-retry' }), false);
    } else {
      showState(skelHtml('Loading search', 'rows', 3), true);
    }
    return;
  }
  if (!terms.length) {
    showState(emptyHtml('Type a player (“Littler”), an event (“Matchplay”) or a city to search.'));
    return;
  }
  const hits = index
    .filter(x => terms.every(t => x.k.includes(t)))
    .map(x => ({ x, r: 'pen'.indexOf(x.t) * 10 + (x.k.split(/\s+/).some((w: string) => w.startsWith(terms[0])) ? 0 : 5) }))
    .sort((a, b) => a.r - b.r)
    .map(({ x }) => x)
    .slice(0, 12);
  if (!hits.length) {
    showState(
      emptyHtml(
        `No results for “${esc(v.trim())}”. Check the spelling, try a surname, or browse <a href="/rankings">rankings</a>, <a href="/calendar">calendar</a> or <a href="/news">news</a>.`,
      ),
    );
    return;
  }
  if (state) {
    setBusy(state, false);
    state.innerHTML = '';
    state.hidden = true;
  }
  ul.hidden = false;
  ul.innerHTML = hits
    .map(
      (x, i) =>
        `<li role="option" id="sr-${i}" aria-selected="${i === 0}"><a tabindex="-1" href="${x.u}"><span class="s-k s-${x.t}">${kind[x.t]}</span><span class="s-t"><span class="s-n">${x.c ? `<img class="flag" src="/flags/${String(x.c).toLowerCase()}.svg" alt="" width="16" height="12"> ` : ''}${esc(x.n)}</span><span class="s-s">${esc(x.s)}</span></span></a></li>`,
    )
    .join('');
  sq.setAttribute('aria-expanded', 'true');
  current(0);
}
document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-open-search]')) {
    e.preventDefault();
    openSearch();
  }
  if (t.closest('[data-search-retry]')) {
    loadIndex();
    const q = document.getElementById('sq') as HTMLInputElement | null;
    if (q) render(q.value);
    return;
  }
  const dlg = document.getElementById('search') as HTMLDialogElement;
  if (t === dlg || t.closest('[data-close-search]')) dlg.close();
  if (t.closest('#sr a, #sr-state a')) dlg.close();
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
    if (items[n]) current(n);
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
window.addEventListener('online', () => {
  if (!index && failed) {
    loadIndex();
    const dlg = document.getElementById('search') as HTMLDialogElement | null;
    const q = document.getElementById('sq') as HTMLInputElement | null;
    if (dlg?.open && q) render(q.value);
  }
});
