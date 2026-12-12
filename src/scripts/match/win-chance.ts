import { esc } from '../../lib/html.mjs';
import { patch } from '../../lib/morph.mjs';
import { formatLabel } from '../../lib/pdc.mjs';
import { winPercents } from '../../lib/win-chance.mjs';
import type { Fixture } from '../../lib/pdc-types';
import { COLOURS, surname } from './names';

// Form ratings (player id → [rating, rank]), written into the page at build time.
let ratings: Record<string, [number, number]> | null = null;

/**
 * Win chance from the two players' form (Elo) ratings, for this match's length. Shown before
 * the match, and during it (the pre-match chance, not the score so far). Not once it's over
 * (the ratings include its result), nor when either player isn't rated.
 */
export function winChanceBox(f: Fixture, show: boolean) {
  const box = document.getElementById('wc'),
    out = document.getElementById('wc-box'),
    sub = document.getElementById('wc-sub');
  if (!box || !out || !sub) return;
  if (!show) {
    box.hidden = true;
    return;
  }
  ratings ??= JSON.parse(document.getElementById('elo-r')?.textContent || '{}') as Record<string, [number, number]>;
  const a = f.attributes,
    ps = [a.participant1, a.participant2];
  const r = ps.map(p => ratings![String(p?.participantID || '')]);
  if (!r[0] || !r[1]) {
    if (!box.hidden) box.hidden = true;
    return;
  }
  const ts = a.tournamentStage || {},
    sets = (ts.numberOfSets || 0) > 1;
  const fmt = { sets, bestOf: sets ? ts.numberOfSets : ts.numberOfLegsPerSet, legsPerSet: ts.numberOfLegsPerSet };
  const pc = winPercents(r[0][0], r[1][0], fmt);
  const side = (k: number) =>
    `<div class="hh-n${k ? ' r' : ''}"><b class="poster-num${pc[k] > pc[1 - k] ? ' lead' : ''}">${pc[k]}%</b><span>${esc(surname(ps[k]))}</span><small class="wc-elo">Form ${r[k][0]} · #${r[k][1]}</small></div>`;
  patch(
    out,
    `<div class="hh-sum">${side(0)}<div class="hh-bar" role="img" aria-label="${esc(`${surname(ps[0])} ${pc[0]}%, ${surname(ps[1])} ${pc[1]}%`)}"><i style="width:${pc[0]}%;background:${COLOURS[0]}"></i><i style="width:${pc[1]}%;background:${COLOURS[1]}"></i></div>${side(1)}</div>`,
  );
  const len = formatLabel({ sets, bestOf: fmt.bestOf });
  sub.textContent = `From each player's form rating (every PDC main-tour match over the last 12 months, floor events included)${len ? `, for a ${len.replace(/^First/, 'first')} match: the longer the match, the more it favours the stronger player` : ''}.`;
  if (box.hidden) box.hidden = false;
}
