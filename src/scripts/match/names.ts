// Match centre: player names, colours, the back link and the share button.
import { esc } from '../../lib/html.mjs';
import type { Participant } from '../../lib/pdc-types';

/** Player 1 board red and player 2 board green, used in charts and legends. */
export const COLOURS = ['var(--p1)', 'var(--p2)'];

/** Lowercase surname particles kept with the surname line (e.g. "van Gerwen", "De Zwaan", "van den Bergh"). */
const SURNAME_PARTICLES = new Set([
  'van',
  'von',
  'de',
  'den',
  'der',
  'del',
  'della',
  'da',
  'dos',
  'du',
  'la',
  'le',
  'ten',
  'ter',
  'te',
  'op',
  'di',
  'st',
  'st.',
]);

export const fullName = (p?: Participant) => [p?.firstName, p?.lastName].filter(Boolean).join(' ');

/** Split a player's name into given name and surname, keeping multi-part surname particles on the surname line. */
export function splitName(p?: Participant): { first: string; last: string } {
  const f = (p?.firstName || '').trim();
  const l = (p?.lastName || '').trim();
  if (f && l) {
    const fw = f.split(/\s+/);
    const lw = l.split(/\s+/);
    while (fw.length > 1 && SURNAME_PARTICLES.has(fw[fw.length - 1].toLowerCase())) {
      lw.unshift(fw.pop()!);
    }
    return { first: fw.join(' '), last: lw.join(' ') };
  }
  if (l) return { first: '', last: l };
  if (!f) return { first: '', last: '' };
  const words = f.split(/\s+/);
  if (words.length === 1) return { first: '', last: words[0] };
  const lw = [words.pop()!];
  while (words.length > 1 && SURNAME_PARTICLES.has(words[words.length - 1].toLowerCase())) {
    lw.unshift(words.pop()!);
  }
  return { first: words.join(' '), last: lw.join(' ') };
}

export const surname = (p?: Participant) => splitName(p).last || fullName(p);

/** The name for the header: given name smaller on top, surname large below in poster caps. */
export const nameHtml = (p?: Participant) => {
  const { first, last } = splitName(p);
  const parts: string[] = [];
  if (first) parts.push(`<span class="nf">${esc(first)}</span>`);
  if (last) {
    const longest = Math.max(...last.split(/\s+/).map(w => w.length));
    const cls = last.length >= 16 || longest >= 13 ? 'nl nl--xlong' : last.length >= 12 || longest >= 10 ? 'nl nl--long' : 'nl';
    parts.push(`<span class="${cls}">${esc(last)}</span>`);
  }
  return parts.join(' ');
};

/** Back to the event on the match's day (the event page opens the round they were looking at, or "All rounds"). */
export function backHref(tournamentId: unknown, date?: string) {
  let day = date || '';
  try {
    if (sessionStorage.getItem(`oche-day:${tournamentId}`) === 'all') day = 'all';
  } catch {
    /* storage blocked */
  }
  return `/tournament/${tournamentId}${day === 'all' ? '?round=all' : day ? `?day=${day}` : ''}`;
}

const SHARE_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** A share button for a finished match (wired once by wireShare). */
export const shareIcon = (text: string, id: unknown) =>
  ` <button type="button" class="share-ic" data-share data-text="${esc(text)}" data-id="${esc(id ?? '')}" aria-label="Share result" title="Share result">${SHARE_SVG}</button>`;

/** Share a finished match: the phone's share sheet, else copy the link. One listener for the whole site. */
export function wireShare() {
  const w = window as Window & { __ocheShare?: boolean };
  if (w.__ocheShare) return;
  w.__ocheShare = true;
  document.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-share]');
    if (!b) return;
    const url = `${location.origin}/match?id=${b.dataset.id}`,
      text = b.dataset.text || '';
    try {
      if (navigator.share) {
        await navigator.share({ title: text, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      b.classList.add('copied');
      b.title = 'Link copied';
      setTimeout(() => {
        b.classList.remove('copied');
        b.title = 'Share result';
      }, 2000);
    } catch {
      /* cancelled */
    }
  });
}
