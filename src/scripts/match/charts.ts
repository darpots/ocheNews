// Match centre stats: the side-by-side comparison, the running-average chart (with
// its tooltip) and the leg-by-leg table.
import { scoreHtml } from '../../lib/format.mjs';
import { scoreBands, BANDS, visitStats } from '../../lib/score-bands.mjs';
import { esc } from '../../lib/html.mjs';
import type { PlayerStats, TimelineAttributes } from '../../lib/pdc-types';
import type { LegSummary } from './header';
import { COLOURS } from './names';

type Row = [label: string, value1: number | null | undefined, value2: number | null | undefined, show: (v: number) => string];

/** Two-sided bars for each statistic: higher is better, the better side highlighted. */
export function compare(t: TimelineAttributes) {
  const m = t.fixtureMeta;
  if (!m?.participant1Data) return '<p class="muted">Stats appear once the match starts.</p>';
  const a: PlayerStats = m.participant1Data,
    b: PlayerStats = m.participant2Data || {};
  const bands = scoreBands(t.legs);
  // The live feed has no first 9 average or highest checkout: work them out from the visits.
  const vs = visitStats(t.legs);
  const count = (v: number) => String(v);
  const rows: Row[] = [
    ['Three-dart average', a.threeDartAverage, b.threeDartAverage, v => v.toFixed(2)],
    ['First 9 average', a.first9Average ?? vs.first9[0], b.first9Average ?? vs.first9[1], v => v.toFixed(2)],
    // 180s, 171+, 131+ and 91+ counted from every visit when all the legs have them; otherwise the feed's own 140+ and 100+.
    ...(bands
      ? BANDS.map(([label], i): Row => [label, bands[i][0], bands[i][1], count])
      : ([
          ['180s', a.score180, b.score180, count],
          ['140+', a.score140plus ?? a.score140Plus, b.score140plus ?? b.score140Plus, count],
          ['100+', a.score100plus ?? a.score100Plus, b.score100plus ?? b.score100Plus, count],
        ] as Row[])),
    ['Checkout %', a.checkoutPercentage, b.checkoutPercentage, v => `${Number(v).toFixed(1)}%`],
    ['Highest checkout', a.highestCheckout || vs.hiCheckout[0], b.highestCheckout || vs.hiCheckout[1], v => String(v || '–')],
  ];
  return rows
    .filter(([, x, y]) => x != null || y != null)
    .map(([label, x, y, show]) => {
      const X = Number(x) || 0,
        Y = Number(y) || 0,
        max = Math.max(X, Y, 1);
      return `<div class="cr"><span class="v l${X > Y ? ' hi' : ''}">${show(X)}</span>
      <div class="bars"><i class="b0" style="width:${(X / max) * 100}%"></i></div>
      <span class="lab">${label}</span>
      <div class="bars r"><i class="b1" style="width:${(Y / max) * 100}%"></i></div>
      <span class="v r${Y > X ? ' hi' : ''}">${show(Y)}</span></div>`;
    })
    .join('');
}

export function legend(names: string[]) {
  return names.map((n, i) => `<span><i style="background:${COLOURS[i]}"></i>${esc(n)}</span>`).join('');
}

/** Running three-dart average after each leg: one line per player, with a crosshair tooltip. */
export function runAvg(legs: LegSummary[], names: string[]) {
  if (!legs.length) return '<p class="muted">No legs completed yet.</p>';
  const pts = [0, 1].map(i => {
    let p = 0,
      d = 0;
    return legs.map(l => {
      const s = i ? l.b : l.a;
      p += s.pts;
      d += s.darts;
      return d ? (p / d) * 3 : null;
    });
  });
  const all = pts.flat().filter((v): v is number => v != null);
  const lo = Math.floor((Math.min(...all) - 3) / 5) * 5,
    hi = Math.ceil((Math.max(...all) + 3) / 5) * 5;
  const W = 720,
    H = 240,
    L = 40,
    R = 16,
    T = 12,
    B = 28;
  const x = (i: number) => L + (legs.length === 1 ? (W - L - R) / 2 : (i / (legs.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += (hi - lo) / 4) ticks.push(v);
  const grid = ticks
    .map(
      v =>
        `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 8}" y="${y(v) + 4}" class="ax" text-anchor="end">${Math.round(v)}</text>`,
    )
    .join('');
  const xl = legs
    .map((_, i) =>
      legs.length <= 14 || i % Math.ceil(legs.length / 14) === 0 ? `<text x="${x(i)}" y="${H - 8}" class="ax" text-anchor="middle">${i + 1}</text>` : '',
    )
    .join('');
  const lines = pts
    .map(
      (s, k) =>
        `<polyline points="${s.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).join(' ')}" fill="none" stroke="${COLOURS[k]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
    )
    .join('');
  const ends = pts
    .map((s, k) => {
      const v = s[s.length - 1];
      return v == null ? '' : `<circle cx="${x(s.length - 1)}" cy="${y(v)}" r="4" fill="${COLOURS[k]}" stroke="#fff" stroke-width="2"/>`;
    })
    .join('');
  const hits = legs
    .map(
      (_, i) =>
        `<rect x="${x(i) - (W - L - R) / Math.max(legs.length, 2) / 2}" y="${T}" width="${(W - L - R) / Math.max(legs.length, 2)}" height="${H - T - B}" fill="transparent" data-i="${i}"/>`,
    )
    .join('');
  return (
    `<div class="svgwrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Running three-dart average by leg">${grid}${xl}${lines}${ends}<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" hidden/>${hits}</svg><div class="tip" hidden></div></div>` +
    // eslint-disable-next-line no-useless-escape -- "<\/script>" must not close a script if this is ever inlined
    `<script type="application/json" class="rd">${JSON.stringify({ pts, names, W, L, R, n: legs.length })}<\/script>`
  );
}

/** One row per leg: who won it (and whether it was a break of throw), how, and the score after it. */
export function legTable(legs: LegSummary[], names: string[]) {
  const multiSet = legs.some(x => x.set > 1);
  const tally = [0, 0];
  return `<thead><tr><th>Leg</th><th>Winner</th><th class="n">Darts</th><th class="n"><span class="wide-only">Checkout</span><span class="narrow-only">Out</span></th><th class="n">Score</th></tr></thead><tbody>${legs
    .map(l => {
      const w = l.winner,
        ws = w == null ? null : w ? l.b : l.a;
      if (w != null) tally[w]++;
      const who =
        w == null
          ? `<span class="ip">In play</span>`
          : `<i class="dot" style="background:${COLOURS[w]}"></i>${esc(names[w])}${w !== l.starter ? ' <span class="brk">Break</span>' : ''}`;
      return `<tr${w == null ? ' class="open"' : ''}><td class="lg-n">${multiSet ? `${l.set}.` : ''}${l.n}</td><td class="lg-w">${who}</td><td class="n">${ws?.darts ?? '–'}</td><td class="n">${ws?.checkout ?? '–'}</td><td class="n sc">${w == null ? '' : scoreHtml(tally[0], tally[1])}</td></tr>`;
    })
    .join('')}</tbody>`;
}

// ---- Chart tooltip ---------------------------------------------------------
// The leg the tooltip is showing (null: none). Kept here, not in the chart, because
// live updates patch the chart in place and would otherwise hide it mid-look.
let tipAt: number | null = null;
type ChartData = { pts: (number | null)[][]; names: string[]; W: number; L: number; R: number; n: number };
const chartData = (): ChartData | null => {
  const rd = document.querySelector('#runavg .rd');
  return rd ? JSON.parse(rd.textContent || 'null') : null;
};

function showTip(i: number | null) {
  const wrap = document.querySelector<HTMLElement>('#runavg .svgwrap'),
    d = chartData();
  if (!wrap || !d) return;
  const svg = wrap.querySelector('svg')!,
    tip = wrap.querySelector<HTMLElement>('.tip')!,
    xh = svg.querySelector<SVGLineElement>('.xh')!;
  if (i == null || i >= d.n) {
    tip.hidden = true;
    xh.setAttribute('hidden', '');
    return;
  }
  const cx = d.L + (d.n === 1 ? (d.W - d.L - d.R) / 2 : (i / (d.n - 1)) * (d.W - d.L - d.R));
  xh.setAttribute('x1', String(cx));
  xh.setAttribute('x2', String(cx));
  xh.removeAttribute('hidden');
  tip.innerHTML = `<b>After leg ${i + 1}</b>${d.names.map((n, k) => `<span><i style="background:${COLOURS[k]}"></i>${esc(n)} ${d.pts[k][i] != null ? d.pts[k][i]!.toFixed(2) : '–'}</span>`).join('')}`;
  tip.hidden = false;
  // Centred on the leg, but kept inside the chart at the first and last legs (on a phone it ran off the screen).
  const w = wrap.clientWidth,
    half = tip.offsetWidth / 2,
    px = (cx / d.W) * w;
  tip.style.left = `${Math.min(Math.max(px, half), w - half)}px`;
}

/** Call after each redraw of the chart: puts the tooltip back and wires the pointer once per chart. */
export function wireTip() {
  const wrap = document.querySelector<HTMLElement & { __tip?: boolean }>('#runavg .svgwrap');
  if (!wrap) return;
  if (tipAt != null) showTip(tipAt);
  if (wrap.__tip) return;
  wrap.__tip = true;
  // The leg nearest the pointer, from its position across the chart (works for a finger
  // sliding along, which doesn't move from one hit box to the next the way a mouse does).
  const legAt = (e: PointerEvent) => {
    const d = chartData();
    if (!d?.n) return null;
    const box = wrap.querySelector('svg')!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * d.W;
    return d.n === 1 ? 0 : Math.min(d.n - 1, Math.max(0, Math.round(((x - d.L) / (d.W - d.L - d.R)) * (d.n - 1))));
  };
  const move = (e: PointerEvent) => {
    const i = legAt(e);
    if (i != null && i !== tipAt) {
      tipAt = i;
      showTip(i);
    }
  };
  wrap.addEventListener('pointermove', move);
  wrap.addEventListener('pointerdown', move);
  // A mouse leaving the chart hides it; on a touch screen it stays after the finger lifts, until a tap elsewhere.
  wrap.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse') {
      tipAt = null;
      showTip(null);
    }
  });
}

// A tap anywhere outside the chart hides its tooltip; a new page starts with none.
document.addEventListener('pointerdown', e => {
  if (tipAt != null && !(e.target as Element).closest?.('#runavg .svgwrap')) {
    tipAt = null;
    showTip(null);
  }
});
document.addEventListener('astro:page-load', () => {
  tipAt = null;
});
