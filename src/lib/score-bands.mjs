// Visit-score bands for the match stats: 180s, then 171+, 131+ and 91+.
// Each band stops where the next one up starts (171+ is 171–179, 131+ is 131–170,
// 91+ is 91–130), the way PDC counts 140+ and 100+. Busts don't count.

/** @type {[label: string, min: number, max: number][]} */
export const BANDS = [
  ['180s', 180, 180],
  ['171+', 171, 179],
  ['131+', 131, 170],
  ['91+', 91, 130],
];

/**
 * Counts per band for each player from the legs' visits: [[p1, p2], ...] in BANDS order.
 * null when an earlier leg has no visits (a partial count would mislead); the
 * last leg may be empty, as it is the moment a new leg starts.
 */
export function scoreBands(legs) {
  const L = (legs || []).slice().sort((a, b) => (a.setNumber ?? 1) - (b.setNumber ?? 1) || (a.legNumber ?? 0) - (b.legNumber ?? 0));
  if (!L.length || L.slice(0, -1).some(l => !(l.visits || []).length) || !(L[0].visits || []).length) return null;
  const out = BANDS.map(() => [0, 0]);
  for (const l of L)
    for (const v of l.visits || []) {
      if (v.isBust) continue;
      const s = v.score || 0,
        k = v.isParticipant1 ? 0 : 1;
      BANDS.forEach(([, lo, hi], i) => {
        if (s >= lo && s <= hi) out[i][k]++;
      });
    }
  return out;
}

/**
 * First 9 average and highest checkout for each player, worked out from the visits
 * (the live feed doesn't send them): { first9: [p1, p2], hiCheckout: [p1, p2] }.
 * first9 is the average of each leg's first three visits (a bust scores 0); null
 * for a player with no visits yet. hiCheckout is 0 until someone checks out.
 */
export function visitStats(legs) {
  const pts = [0, 0],
    n = [0, 0],
    hi = [0, 0];
  for (const l of legs || []) {
    const seen = [0, 0];
    for (const v of (l.visits || []).slice().sort((a, b) => a.order - b.order)) {
      const k = v.isParticipant1 ? 0 : 1,
        s = v.isBust ? 0 : v.score || 0;
      if (seen[k] < 3) {
        pts[k] += s;
        n[k]++;
        seen[k]++;
      }
      if (!v.isBust && v.remaining === 0 && s > hi[k]) hi[k] = s;
    }
  }
  return { first9: [0, 1].map(k => (n[k] ? pts[k] / n[k] : null)), hiCheckout: hi };
}
