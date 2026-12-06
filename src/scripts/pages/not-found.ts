// Browser script for the 404 page: tap the board to throw three darts. Each lands near
// where you tapped (a real throw scatters), is scored like a real board, and the three
// add up on the scorer, with the caller's call for the visit.

// The board, as drawn in 404.astro: millimetres from the centre, numbers clockwise from 20.
const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R = { bull: 6.35, outer: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170 };
// How far a dart strays from the aim (mm): enough that a treble is a good throw.
const SCATTER = 11;
const SVG = 'http://www.w3.org/2000/svg';

type Hit = { label: string; points: number };

/** The score for a dart at x, y (mm from the centre, y down). */
export function scoreAt(x: number, y: number): Hit {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { label: 'Bull', points: 50 };
  if (r <= R.outer) return { label: '25', points: 25 };
  if (r > R.doubleOut) return { label: 'Miss', points: 0 };
  const deg = ((((Math.atan2(x, -y) * 180) / Math.PI + 9) % 360) + 360) % 360;
  const n = BOARD[Math.floor(deg / 18)];
  if (r >= R.trebleIn && r <= R.trebleOut) return { label: `T${n}`, points: 3 * n };
  if (r >= R.doubleIn) return { label: `D${n}`, points: 2 * n };
  return { label: String(n), points: n };
}

/** What the caller says about a three-dart visit. */
export function callFor(hits: Hit[]): string {
  const total = hits.reduce((s, h) => s + h.points, 0);
  if (total === 180) return '<strong>One hundred and eightyyy!</strong> Wrong page, perfect visit.';
  if (hits.every(h => h.label === 'Bull')) return '<strong>Three in the bull.</strong> Now that is finding your target.';
  if (total >= 140) return `<strong>Ton-forty!</strong> ${total} on a page that doesn't exist.`;
  if (total >= 100) return `<strong>Ton${total > 100 ? '-plus' : ''}.</strong> ${total}, and still nothing on this page.`;
  if (total === 26) return '<strong>26: bed and breakfast.</strong> The classic. Try the checkout below.';
  if (total === 0) return '<strong>No score.</strong> Much like this page.';
  if (hits.every(h => h.points === 0)) return '<strong>No score.</strong> Much like this page.';
  return `<strong>${total}.</strong> Tap the board to go again.`;
}

const gauss = () => {
  let u = 0,
    v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

function init() {
  const board = document.getElementById('board') as HTMLButtonElement | null;
  const svg = board?.querySelector('svg');
  const layer = document.getElementById('darts');
  const throws = [...document.querySelectorAll<HTMLElement>('#throws b')];
  const total = document.getElementById('total');
  const call = document.getElementById('call');
  if (!board || !svg || !layer || !total || !call) return;
  let hits: Hit[] = [];

  board.addEventListener('click', e => {
    // A new visit after three darts: pull them out first.
    if (hits.length === 3) {
      hits = [];
      layer.replaceChildren();
      throws.forEach(b => (b.textContent = '–'));
    }
    // Aim where tapped (the keyboard aims at the treble 20), then scatter.
    let ax = 0,
      ay = -103;
    const m = svg.getScreenCTM();
    if (e.detail > 0 && m) {
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      ax = p.x;
      ay = p.y;
    }
    const x = Math.max(-245, Math.min(245, ax + gauss() * SCATTER)),
      y = Math.max(-245, Math.min(245, ay + gauss() * SCATTER));
    const hit = scoreAt(x, y);
    hits.push(hit);

    const g = document.createElementNS(SVG, 'g');
    g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const inner = document.createElementNS(SVG, 'g');
    inner.setAttribute('class', 'dart fly');
    const use = document.createElementNS(SVG, 'use');
    use.setAttribute('href', '#dart');
    inner.append(use);
    g.append(inner);
    layer.append(g);

    throws[hits.length - 1].textContent = hit.points ? `${hit.label}` : 'Miss';
    total.textContent = String(hits.reduce((s, h) => s + h.points, 0));
    call.innerHTML =
      hits.length === 3
        ? callFor(hits)
        : `<strong>${hit.points ? `${hit.label}: ${hit.points}` : 'Off the board'}.</strong> ${3 - hits.length} dart${hits.length === 2 ? '' : 's'} left.`;
  });
}
document.addEventListener('astro:page-load', init);
