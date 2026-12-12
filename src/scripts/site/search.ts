// Site search (⌘K / Ctrl+K): a dialog over /search.json (players, events, news).
// Loaded on first use: the Layout's shell script imports this module when the search is
// first opened, then calls openSearch().
//
// Pattern: a search field over a plain list of real links (no listbox: links inside options
// are nested interactive controls). Down Arrow moves focus from the field into the results,
// Up/Down move between them, Up from the first returns to the field, Enter in the field opens
// the first result, and typing anywhere in the list goes back to the field. The result count
// is announced politely (#sr-status).
import { esc } from '../../lib/html.mjs';
import { emptyHtml, errorHtml, setBusy, skelHtml } from './states';

let index: any[] | null = null;
let loading: Promise<void> | null = null;
let failed = false;
const kind: Record<string, string> = { p: 'Player', e: 'Event', n: 'News' };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;

let announceTimer: ReturnType<typeof setTimeout> | undefined;
/** Polite status for screen readers, settled briefly so each keystroke doesn't speak. */
function announce(text: string) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    const s = $('sr-status');
    if (s && s.textContent !== text) s.textContent = text;
  }, 400);
}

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
      const dlg = $<HTMLDialogElement>('search');
      const q = $<HTMLInputElement>('sq');
      if (dlg?.open && q) render(q.value);
    });
}

export function openSearch() {
  const dlg = $<HTMLDialogElement>('search');
  const q = $<HTMLInputElement>('sq');
  if (!dlg || !q) return;
  if (!dlg.open) dlg.showModal();
  q.value = '';
  loadIndex();
  render('');
  q.focus();
}

function render(v: string) {
  const ul = $('sr')!;
  const state = $('sr-state');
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
    announce('');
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
    announce(`No results for ${v.trim()}`);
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
      x =>
        `<li><a href="${esc(x.u)}"><span class="s-k s-${x.t}">${kind[x.t]}</span><span class="s-t"><span class="s-n">${x.c ? `<img class="flag" src="/flags/${String(x.c).toLowerCase()}.svg" alt="" width="16" height="12"> ` : ''}${esc(x.n)}</span><span class="s-s">${esc(x.s)}</span></span></a></li>`,
    )
    .join('');
  announce(
    `${hits.length === 12 ? 'Top 12 results' : hits.length === 1 ? '1 result' : `${hits.length} results`}. Down arrow to move through them, Enter opens the first.`,
  );
}

document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const dlg = $<HTMLDialogElement>('search');
  if (!dlg?.open) return;
  if (t.closest('[data-search-retry]')) {
    loadIndex();
    const q = $<HTMLInputElement>('sq');
    if (q) render(q.value);
    return;
  }
  if (t === dlg || t.closest('[data-close-search]')) dlg.close();
  if (t.closest('#sr a, #sr-state a')) dlg.close();
});

document.addEventListener('keydown', e => {
  const dlg = $<HTMLDialogElement>('search');
  if (!dlg?.open || e.metaKey || e.ctrlKey || e.altKey) return;
  const q = $<HTMLInputElement>('sq')!;
  const links = [...document.querySelectorAll<HTMLAnchorElement>('#sr a')];
  const at = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!links.length) return;
    e.preventDefault();
    const down = e.key === 'ArrowDown';
    if (at < 0) {
      if (down) links[0].focus();
      return;
    }
    if (!down && at === 0) q.focus();
    else links[Math.max(0, Math.min(links.length - 1, at + (down ? 1 : -1)))].focus();
    return;
  }
  if (e.key === 'Enter' && document.activeElement === q && links[0]) {
    e.preventDefault();
    links[0].click();
    return;
  }
  // Typing while a result has focus carries on in the search field.
  if (at >= 0 && (e.key.length === 1 || e.key === 'Backspace')) q.focus();
});

document.addEventListener('input', e => {
  if ((e.target as HTMLElement).id === 'sq') render((e.target as HTMLInputElement).value);
});

window.addEventListener('online', () => {
  if (!index && failed) {
    loadIndex();
    const dlg = $<HTMLDialogElement>('search');
    const q = $<HTMLInputElement>('sq');
    if (dlg?.open && q) render(q.value);
  }
});
