// Small shared helpers for building pages, used on the server and in the browser.

/** Text made safe to put inside HTML (element content or a quoted attribute). */
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Uppercase Archivo advances in em at poster width (66) and weight 850.
const posterAdvances = {
  A: 0.541,
  B: 0.519,
  C: 0.536,
  D: 0.534,
  E: 0.484,
  F: 0.426,
  G: 0.568,
  H: 0.541,
  I: 0.264,
  J: 0.462,
  K: 0.537,
  L: 0.446,
  M: 0.718,
  N: 0.545,
  O: 0.578,
  P: 0.503,
  Q: 0.578,
  R: 0.531,
  S: 0.488,
  T: 0.491,
  U: 0.532,
  V: 0.51,
  W: 0.745,
  X: 0.522,
  Y: 0.51,
  Z: 0.494,
  ' ': 0.121,
  '-': 0.25,
};

/** Poster surname with its estimated width in em for container-relative sizing. */
export function posterSurname(name) {
  const caps = name.toUpperCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();
  // Allow for kerning and use a full em for glyphs outside the measured set.
  const width = Array.from(caps).reduce((sum, char) => sum + (posterAdvances[char] ?? 1) + 0.005, 0);
  return `<span class="nl" style="--surname-width:${Math.max(1, width).toFixed(3)}">${esc(name)}</span>`;
}

/**
 * JSON that is safe to put inside a <script> element (or any HTML): characters that could
 * close the element or start markup are written as \u escapes, so the JSON value is unchanged.
 * Use this for every <script type="application/json"> and for JSON built into HTML strings.
 * @param {unknown} value
 */
export const jsonForScript = value => JSON.stringify(value ?? null).replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * The UK calendar date (YYYY-MM-DD) of a moment, by default now.
 * @param {Date | string | number} [when]
 */
export const ukDate = (when = new Date()) => new Date(when).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
