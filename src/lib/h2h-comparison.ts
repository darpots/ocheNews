import type { PlayPlayer } from './play-data';
import { surnameOf } from './pdc.mjs';
import { esc } from './html.mjs';

export type ComparisonPlayer = Pick<
  PlayPlayer,
  'id' | 'name' | 'slug' | 'pos' | 'cut' | 'country' | 'avg' | 'f9' | 't80' | 'co' | 'hi' | 'titles' | 'won' | 'lost' | 'nine'
>;

const last = (n: string) => surnameOf({ name: n }) || n;
const ini = (n: string) =>
  n
    .split(/\s+/)
    .map(w => w[0])
    .slice(0, 2)
    .join('');

function side(p: ComparisonPlayer, k: number) {
  const fig = p.cut
    ? `<img class="duel__cut" src="${esc(p.cut)}" alt="" width="666" height="900">`
    : `<span class="duel__initials" aria-hidden="true">${esc(ini(p.name))}</span>`;
  return `<div class="duel__side duel__side--${k ? 'b' : 'a'}">
      <div class="duel__fig">${fig}</div>
      <a class="duel__name" href="/players/${esc(p.slug)}">${esc(last(p.name))}</a>
      <span class="duel__sub">${esc(p.country)} · World #${esc(p.pos)}</span>
    </div>`;
}

export function renderComparison(a: ComparisonPlayer, b: ComparisonPlayer) {
  const rows: [string, (p: ComparisonPlayer) => number | null, (n: number) => string][] = [
    ['World ranking', p => p.pos, n => `#${n}`],
    ['Average, last 12 months', p => p.avg, n => n.toFixed(2)],
    ['First 9', p => p.f9, n => n.toFixed(2)],
    ['180s', p => p.t80, n => String(n)],
    ['Checkout', p => p.co, n => `${n.toFixed(1)}%`],
    ['Best checkout', p => p.hi, n => String(n)],
    ['Titles', p => p.titles, n => String(n)],
    ['Win rate', p => (p.won + p.lost ? (p.won / (p.won + p.lost)) * 100 : null), n => `${n.toFixed(0)}%`],
    ['Career nine-darters', p => p.nine, n => String(n)],
  ];

  return `<section class="stage on-stage h2h-stage" aria-label="${esc(a.name)} against ${esc(b.name)}">
        <div class="duel">
          ${side(a, 0)}
          ${side(b, 1)}
          <div class="duel__mid"><p class="mid__time num">v</p><span class="lbl">Last 12 months</span></div>
        </div>
        <div class="tape h2h-tape num" role="table" aria-label="Last 12 months">
          ${rows
            .map(([label, f, fmt]) => {
              const x = f(a),
                y = f(b);
              return `<div class="tape__row" role="row"><b role="cell">${x == null ? '–' : esc(fmt(x))}</b><span role="rowheader">${esc(label)}</span><b role="cell">${y == null ? '–' : esc(fmt(y))}</b></div>`;
            })
            .join('')}
        </div>
      </section>
      <section class="h2h-meet" id="h-meet" aria-busy="true">
        <h2>Every meeting</h2>
        <p class="note" id="h-sum"></p>
        <div class="h2h" id="h-list">
          <span class="visually-hidden" role="status">Loading head-to-head meetings</span>
          <div class="skel-stack" aria-hidden="true">
            <div class="skel skel--line"></div>
            <div class="skel skel--bar"></div>
            <div class="skel skel--row"></div>
            <div class="skel skel--row"></div>
            <div class="skel skel--row"></div>
          </div>
        </div>
      </section>`;
}
