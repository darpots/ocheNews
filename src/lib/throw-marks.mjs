// Live leg markers shared by the match page and the homepage tile:
// a small dart by the player who started the leg, and three pips under the
// thrower's score for the darts still in hand this visit (each one empties as it lands).
import { DART } from './dart.mjs';

/**
 * A small dart flying in at the score (mirrored for the right-hand player in CSS): the site's
 * dart (src/lib/dart.mjs) in one colour, its barrel rings and flight vane cut in the header's
 * ink colour (it only sits on the dark header).
 */
export function startDart(cls = 'start-dart') {
  const parts = [DART.point, DART.barrel, DART.shaft, DART.flight].map(d => `<path d="${d}"/>`).join('');
  return (
    `<svg class="${cls}" viewBox="0 0 64 48" width="40" height="30" fill="currentColor" role="img" aria-label="Started this leg"><title>Started this leg</title>` +
    `<g transform="translate(32 24) rotate(30) scale(-.62 .62) translate(-50 -12)">${parts}` +
    `<path d="${DART.grip}" stroke="#07080b" stroke-width="1.1" fill="none"/><path d="${DART.vane}" stroke="#07080b" stroke-width="1" fill="none"/></g></svg>`
  );
}

/**
 * Three pips: darts left in hand this visit. on: this player is throwing (otherwise the
 * pips keep their place but don't show, so nothing shifts when the throw changes).
 * dartsIn: darts thrown so far in the visit (0-3).
 */
export function dartPips(on, dartsIn = 0, cls = 'pips') {
  const left = on ? Math.max(0, 3 - (dartsIn || 0)) : 3;
  const label = on ? `${left} dart${left === 1 ? '' : 's'} left this visit` : '';
  return `<span class="${cls}${on ? ' on' : ''}"${on ? ` role="img" aria-label="${label}" title="${label}"` : ' aria-hidden="true"'}>${[0, 1, 2].map(i => `<i${i < left ? ' class="in"' : ''}></i>`).join('')}</span>`;
}

/** How long the white visit-score card stays up after its score changes (ms). */
export const CARD_MS = 3000;
const cards = new Map(); // slot -> { key, at }

/**
 * The visit-score card shows for CARD_MS after its score changes, then goes. Call on every
 * redraw with the card's slot (one per player per board) and a key for what it shows (the
 * visit, or the running total so far): returns the ms it has left (0: leave it out). With a
 * selector, the card is also taken off the page when its time is up, between redraws.
 */
export function cardLeft(slot, key, selector = '', now = Date.now()) {
  const s = cards.get(slot);
  if (!s || s.key !== key) {
    cards.set(slot, { key, at: now });
    if (selector && typeof document !== 'undefined')
      setTimeout(() => {
        const c = cards.get(slot);
        if (c && c.key === key) document.querySelector(selector)?.remove();
      }, CARD_MS + 20);
    return CARD_MS;
  }
  return Math.max(0, CARD_MS - (now - s.at));
}
