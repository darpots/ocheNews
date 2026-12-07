// The site's dart, drawn once and used everywhere a dart appears (live match
// leg marker, 404 page, Play icon). Horizontal, tip at the left (0,12), flight
// at the right, in a 100 x 24 box: a needle point, a slim torpedo barrel with
// grip rings, a short shaft and a standard kite flight with its notch.

export const DART_BOX = { w: 100, h: 24 };

/** The parts, as SVG path data (one silhouette when filled in a single colour). */
export const DART = {
  point: 'M0 12 L15 11.1 L15 12.9 Z',
  barrel: 'M14.5 10.4 Q17 8.7 23 8.5 L46 9 Q51.5 9.4 53 11 L53 13 Q51.5 14.6 46 15 L23 15.5 Q17 15.3 14.5 13.6 Z',
  grip: 'M25 8.7v6.6M28.5 8.8v6.4M32 8.8v6.4M35.5 8.9v6.2M39 8.9v6.2',
  shaft: 'M52.5 10.8 H70 Q71 10.8 71 11.6 V12.4 Q71 13.2 70 13.2 H52.5 Z',
  flight: 'M68 12 L80.5 1.6 Q83 0.4 86 0.9 L98.4 3 Q99.6 3.3 99 4.4 L92.5 12 L99 19.6 Q99.6 20.7 98.4 21 L86 23.1 Q83 23.6 80.5 22.4 Z',
  vane: 'M70 12 H95',
};

/** One-colour dart (currentColor), with the barrel rings and the flight's edge-on vane cut out in `cut`. */
export function dartMono({ cut = 'var(--ink, #07080b)', cls = '', label = '' } = {}) {
  const a11y = label ? ` role="img" aria-label="${label}"><title>${label}</title>` : ' aria-hidden="true">';
  return (
    `<svg class="${cls}" viewBox="0 0 100 24" fill="currentColor"${a11y}` +
    `<path d="${DART.point}"/><path d="${DART.barrel}"/><path d="${DART.shaft}"/><path d="${DART.flight}"/>` +
    `<path d="${DART.grip}" stroke="${cut}" stroke-width="1" fill="none"/>` +
    `<path d="${DART.vane}" stroke="${cut}" stroke-width=".9" fill="none"/></svg>`
  );
}

/** The full-colour dart as SVG markup without the outer <svg> (for <defs>/<g>): steel point and barrel, dark shaft, lime flight. */
export const dartParts = () =>
  `<path d="${DART.point}" fill="#c9ccd3"/>` +
  `<path d="${DART.barrel}" fill="#aab0bb" stroke="#5c616c" stroke-width=".8"/>` +
  `<path d="${DART.grip}" stroke="#5c616c" stroke-width="1" fill="none"/>` +
  `<path d="${DART.shaft}" fill="#2b2d33"/>` +
  `<path d="${DART.flight}" fill="#c8ff2e" stroke="#0b0c10" stroke-width="1" stroke-linejoin="round"/>` +
  `<path d="${DART.vane}" stroke="#0b0c10" stroke-width=".9" opacity=".55"/>`;

/** The full-colour dart as a standalone SVG. */
export const dartColour = (cls = '') => `<svg class="${cls}" viewBox="-1 -1 102 26" aria-hidden="true">${dartParts()}</svg>`;

/** The dart as a 24 x 24 menu icon (filled, currentColor), flying up to the right. */
export const dartIcon = () =>
  '<g transform="translate(12 12) rotate(-40) scale(.235) translate(-50 -12)" fill="currentColor" stroke="none">' +
  [DART.point, DART.barrel, DART.shaft, DART.flight].map(d => `<path d="${d}"/>`).join('') +
  '</g>';
