// Live leg markers shared by the match page and the homepage tile:
// a small dart by the player who started the leg, and three pips under the
// thrower's score for the darts still in hand this visit (each one empties as it lands).

/**
 * A small dart flying in at the score (mirrored for the right-hand player in CSS), drawn as a
 * modern steel-tip dart: No. 2 standard flight (its edge-on wings as a line down the middle),
 * shaft, ringed tungsten barrel and a needle point. The lines are cut in the header's ink colour
 * (it only sits on the dark header).
 */
export function startDart(cls = 'start-dart') {
  return (
    `<svg class="${cls}" viewBox="0 0 64 48" width="40" height="30" fill="currentColor" role="img" aria-label="Started this leg"><title>Started this leg</title>` +
    '<g transform="translate(32 24) rotate(30) translate(-30 -10)">' +
    '<path d="M21.5 9.1Q14 6.4 8.2.6H.8Q0 .6 0 1.4v17.2q0 .8.8.8h7.4Q14 13.6 21.5 10.9Z"/>' +
    '<path d="M0 10h17.5" stroke="#07080b" stroke-width=".55"/>' +
    '<path d="M17 8.95h12.4v2.1H17z"/><path d="M29 8.3h1.5v3.4H29z"/>' +
    '<path d="M30.2 7.7H44q3 0 4.5 1.6v1.4Q47 12.3 44 12.3H30.2Z"/>' +
    '<path d="M34 7.7v4.6M36.3 7.7v4.6M38.6 7.7v4.6M40.9 7.7v4.6" stroke="#07080b" stroke-width=".75"/>' +
    '<path d="M48.4 9.35 59.5 10l-11.1.65Z"/></g></svg>'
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
