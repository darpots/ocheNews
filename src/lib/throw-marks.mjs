// Live leg markers shared by the match page and the homepage tile:
// a small dart by the player who started the leg, and three pips under the
// thrower's score for the darts still in hand this visit (each one empties as it lands).
import { DART } from './dart.mjs';
import { visitShown } from './pdc/live.mjs';

/** Score for the standard visit card. A maximum has its own animated card. */
export function visitCard(leg, k) {
  const visit = visitShown(leg, k);
  return visit?.n === 180 ? null : visit;
}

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
 * Three pips under a score: a dot appears as each dart of the visit lands. on: this player is
 * throwing, dartsIn: darts thrown so far (0-3). For the player who has just thrown, `after` is
 * how many darts their visit took: those dots stay until the next player's first dart lands,
 * so the third dart shows too. The pips keep their place when empty, so nothing shifts.
 * (The class is "hit", not "in": morph.mjs keeps "in" for fade-ins, so a dot could never clear.)
 */
export function dartPips(on, dartsIn = 0, cls = 'pips', after = 0) {
  const n = Math.min(3, on ? dartsIn || 0 : after || 0);
  const label = n ? `${n} dart${n === 1 ? '' : 's'} thrown this visit` : '';
  return `<span class="${cls}${n ? ' on' : ''}"${n ? ` role="img" aria-label="${label}" title="${label}"` : ' aria-hidden="true"'}>${[0, 1, 2].map(i => `<i${i < n ? ' class="hit"' : ''}></i>`).join('')}</span>`;
}

/** The darts the last visit took, for the player who threw it, while the other player has thrown none yet (else 0). */
export function lastVisitDarts(visits, k, throwing, dartsIn) {
  const last = (visits || [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .at(-1);
  if (!last || (last.isParticipant1 ? 0 : 1) !== k || throwing === k || dartsIn) return 0;
  return last.numberOfDartsThrown || 3;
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
