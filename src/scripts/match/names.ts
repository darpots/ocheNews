// Match centre: player names, colours, the back link and the share button.
import { esc } from '../../lib/html.mjs';
import type { Participant } from '../../lib/pdc-types';

/** Player 1 blue, player 2 red (a validated pair), used in every chart and legend. */
export const COLOURS = ['#2b4bff', '#e8362d'];

export const fullName = (p?: Participant) => [p?.firstName, p?.lastName].filter(Boolean).join(' ');
export const surname = (p?: Participant) => p?.lastName || fullName(p);
/** The name for the header: first name and surname in their own spans, so on phones they sit on two lines. */
export const nameHtml = (p?: Participant) =>
  [p?.firstName, p?.lastName]
    .filter(Boolean)
    .map((x, i) => `<span class="n${i ? 'l' : 'f'}">${esc(x)}</span>`)
    .join(' ');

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
