// Match centre stats: the side-by-side comparison, the running-average chart (with
// its tooltip) and the leg-by-leg table.
import { patch } from '../../lib/morph.mjs';
import { scoreHtml } from '../../lib/format.mjs';
import { scoreBands, BANDS, visitStats } from '../../lib/score-bands.mjs';
import { esc, jsonForScript } from '../../lib/html.mjs';
import type { PlayerStats, TimelineAttributes, TournamentStage } from '../../lib/pdc-types';
import type { LegSummary } from './header';
import { COLOURS } from './names';
import { scoreLegs } from './scoring.mjs';

type Row = [label: string, value1: number | null | undefined, value2: number | null | undefined, show: (v: number) => string];

/** Two-sided bars for each statistic: higher is better, the better side highlighted. */
export function comparisonPlayers(names: string[]) {
  return `<div class="cmp-players sec-label"><span>${esc(names[0] || 'Player one')}</span><span>${esc(names[1] || 'Player two')}</span></div>`;
}

export function compare(t: TimelineAttributes, names: string[]) {
  const m = t.fixtureMeta;
  if (!m?.participant1Data) return '<p class="empty state-empty">Match stats appear once the match starts.</p>';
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
  return (
    comparisonPlayers(names) +
    rows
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
      .join('')
  );
}

export function legend(names: string[]) {
  return names.map((n, i) => `<span><i style="background:${COLOURS[i]}"></i>${esc(n)}</span>`).join('');
}

const narrowChart = window.matchMedia('(max-width: 760px)');

export function updateAverageChart(legs: LegSummary[], names: string[]) {
  const chart = document.getElementById('runavg');
  if (!chart) return;
  const draw = () => patch(chart, runAvg(legs, names, narrowChart.matches));
  chartAverageDraw = draw;
  draw();
}

let chartAverageDraw: (() => void) | undefined;
narrowChart.addEventListener('change', () => chartAverageDraw?.());
document.addEventListener('astro:before-swap', () => (chartAverageDraw = undefined));

/** Running three-dart average after each leg: one line per player, with a crosshair tooltip. */
function runAvg(legs: LegSummary[], names: string[], narrow: boolean) {
  if (!legs.length) return '<p class="empty state-empty">Average chart appears after the first completed leg.</p>';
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
  const W = narrow ? 260 : 720,
    H = narrow ? 150 : 240,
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
  const tickCount = narrow ? 8 : 14;
  const xl = legs
    .map((_, i) =>
      legs.length <= tickCount || i % Math.ceil(legs.length / tickCount) === 0
        ? `<text x="${x(i)}" y="${H - 8}" class="ax" text-anchor="middle">${i + 1}</text>`
        : '',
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
    // jsonForScript escapes "<", so player names can't close the element or inject markup.
    `<script type="application/json" class="rd">${jsonForScript({ pts, names, W, L, R, n: legs.length })}</script>`
  );
}

/** One row per leg: who won it (and whether it was a break of throw), how, and the score after it. */
// Legs opened to show every throw: kept between live updates (the table is redrawn each time).
const openLegs = new Set<string>();

/** One player's throws in a leg: each visit's score, 180s and the checkout picked out. */
function throwsLine(side: LegSummary['a'], name: string, colour: string, won: boolean) {
  const avg = side.darts ? ((side.pts / side.darts) * 3).toFixed(2) : '–';
  const t80 = side.visits.filter(v => v.score === 180).length;
  const chips = side.visits
    .map((v, i) => {
      const out = won && i === side.visits.length - 1;
      const cls = v.bust ? 'bust' : out ? 'out' : v.score === 180 ? 'max' : v.score >= 140 ? 'big' : '';
      // The checkout is filled in the player's own colour (red or green), like the rest of the page.
      return `<span class="v${cls ? ` ${cls}` : ''}"${out ? ` style="--out:${colour}"` : ''} title="${v.bust ? 'Bust' : out ? `Checkout ${v.score}` : `${v.score} scored`}">${v.bust ? 'Bust' : v.score}</span>`;
    })
    .join('');
  return `<div class="th-line"><span class="th-who"><i class="dot" style="background:${colour}"></i>${esc(name)}<small>${avg} avg${t80 ? ` · ${t80}×180` : ''}</small></span><span class="th-v">${chips || '<span class="muted">No darts yet</span>'}</span></div>`;
}

export function legTable(legs: LegSummary[], names: string[], multiSet: boolean, format: TournamentStage, matchScore: [number, number]) {
  const scores = scoreLegs(legs, multiSet, format, matchScore);
  return `<thead><tr><th>Leg</th><th>Winner</th><th class="n">Darts</th><th class="n"><span class="wide-only">Checkout</span><span class="narrow-only">Out</span></th>${multiSet ? '<th class="n">Sets</th><th class="n">Legs</th>' : '<th class="n">Score</th>'}</tr></thead><tbody>${legs
    .map((l, i) => {
      const { number, sets, legs: tally, broken } = scores[i];
      const w = l.winner,
        ws = w == null ? null : w ? l.b : l.a;
      const score = multiSet
        ? `<td class="n sc">${scoreHtml(sets[0], sets[1])}</td><td class="n sc">${scoreHtml(tally[0], tally[1])}</td>`
        : `<td class="n sc">${w == null ? '' : scoreHtml(tally[0], tally[1])}</td>`;
      const key = `${l.set}.${l.n}`,
        open = openLegs.has(key);
      const who =
        w == null
          ? `<span class="ip">In play</span>`
          : `<i class="dot" style="background:${COLOURS[w]}"></i>${esc(names[w])}${broken ? ' <span class="brk">Break</span>' : ''}`;
      const first = l.starter === 0 ? [0, 1] : [1, 0];
      const sides = [l.a, l.b];
      const detail = `<tr class="lg-more" id="lg-${key.replace('.', '-')}"${open ? '' : ' hidden'}><td colspan="${multiSet ? 6 : 5}">${first.map(k => throwsLine(sides[k], names[k], COLOURS[k], w === k)).join('')}</td></tr>`;
      return `<tr class="lg-row${w == null ? ' open' : ''}${open ? ' shown' : ''}"><td class="lg-n"><button type="button" class="lg-tog" data-leg="${key}" aria-expanded="${open}" aria-controls="lg-${key.replace('.', '-')}" aria-label="Leg ${number}: show every throw">${number}<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></td><td class="lg-w">${who}</td><td class="n">${ws?.darts ?? '–'}</td><td class="n">${ws?.checkout ?? '–'}</td>${score}</tr>${detail}`;
    })
    .join('')}</tbody>`;
}

/** Open and close a leg's throws (the whole row is the target, the number is the button). */
export function wireLegs() {
  const lt = document.getElementById('lt');
  if (!lt || lt.dataset.wired) return;
  lt.dataset.wired = '1';
  lt.addEventListener('click', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr.lg-row');
    const b = row?.querySelector<HTMLButtonElement>('[data-leg]');
    if (!b) return;
    const key = b.dataset.leg!;
    const open = !openLegs.has(key);
    if (open) openLegs.add(key);
    else openLegs.delete(key);
    b.setAttribute('aria-expanded', String(open));
    row!.classList.toggle('shown', open);
    document.getElementById(`lg-${key.replace('.', '-')}`)!.hidden = !open;
  });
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
