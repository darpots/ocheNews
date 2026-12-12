import type { PlayPlayer } from './play-data';
import { surnameOf } from './pdc.mjs';
import { esc } from './html.mjs';

export type ComparisonPlayer = Pick<
  PlayPlayer,
  'id' | 'name' | 'slug' | 'pos' | 'cut' | 'cutW' | 'cutH' | 'country' | 'avg' | 'f9' | 't80' | 'co' | 'hi' | 'titles' | 'won' | 'lost' | 'nine'
>;

const last = (n: string) => surnameOf({ name: n }) || n;
const ini = (n: string) =>
  n
    .split(/\s+/)
    .map(w => w[0])
    .slice(0, 2)
    .join('');

function cutoutAttrs(p: ComparisonPlayer) {
  const src = p.cut!;
  const w = p.cutW || 400;
  const h = p.cutH || 540;
  const base = src.replace(/-400\.webp$/, '');
  const srcset =
    base !== src ? ` srcset="${esc(`${base}-200.webp 200w, ${base}-400.webp 400w, ${base}-800.webp 800w`)}" sizes="(max-width: 720px) 46vw, 330px"` : '';
  return `src="${esc(src)}"${srcset} width="${w}" height="${h}" decoding="async"`;
}

function side(p: ComparisonPlayer, k: number) {
  const fig = p.cut ? `<img class="duel__cut" ${cutoutAttrs(p)} alt="">` : `<span class="duel__initials" aria-hidden="true">${esc(ini(p.name))}</span>`;
  return `<div class="duel__side duel__side--${k ? 'b' : 'a'}">
      <div class="duel__fig">${fig}</div>
      <a class="duel__name" href="/players/${esc(p.slug)}">${esc(last(p.name))}</a>
      <span class="duel__sub">${esc(p.country)} · World #${esc(p.pos)}</span>
    </div>`;
}

export function renderComparison(a: ComparisonPlayer, b: ComparisonPlayer) {
  const snA = last(a.name);
  const snB = last(b.name);
  // [label, getter, formatter, lowerIsBetter]
  const rows: [string, (p: ComparisonPlayer) => number | null, (n: number) => string, boolean?][] = [
    ['World ranking', p => p.pos, n => `#${n}`, true],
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
          <div class="duel__mid"><p class="mid__time num">v</p><span class="sec-label h2h-mid-lbl">Last 12 months</span></div>
        </div>
        <div class="tape h2h-tape num" role="table" aria-label="Last 12 months comparison: ${esc(snA)} versus ${esc(snB)}">
          <div class="tape__row tape__head" role="row">
            <span class="h2h-col h2h-col--a" role="columnheader"><i class="h2h-dot h2h-dot--a" aria-hidden="true"></i>${esc(snA)}</span>
            <span class="h2h-col h2h-col--mid" role="columnheader">Metric</span>
            <span class="h2h-col h2h-col--b" role="columnheader">${esc(snB)}<i class="h2h-dot h2h-dot--b" aria-hidden="true"></i></span>
          </div>
          ${rows
            .map(([label, f, fmt, lowerBetter]) => {
              const x = f(a),
                y = f(b);
              const both = x != null && y != null && x !== y;
              const aLeads = both && (lowerBetter ? x < y : x > y);
              const bLeads = both && (lowerBetter ? y < x : y > x);
              const clsA = aLeads ? ' class="is-lead"' : bLeads ? ' class="is-trail"' : '';
              const clsB = bLeads ? ' class="is-lead"' : aLeads ? ' class="is-trail"' : '';
              return `<div class="tape__row" role="row"><b role="cell"${clsA}><span class="visually-hidden">${esc(snA)}: </span>${x == null ? '–' : esc(fmt(x))}</b><span role="rowheader">${esc(label)}</span><b role="cell"${clsB}><span class="visually-hidden">${esc(snB)}: </span>${y == null ? '–' : esc(fmt(y))}</b></div>`;
            })
            .join('')}
        </div>
      </section>
      <section class="h2h-meet" id="h-meet" aria-busy="true">
        <h2 class="sec-head">Every meeting</h2>
        <p class="note" id="h-sum" aria-live="polite"></p>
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
