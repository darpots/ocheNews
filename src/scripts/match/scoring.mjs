/**
 * Score each leg in timeline order. The start of the next set confirms the
 * previous set's final leg. For the latest set, use the stage rules and allow
 * the reported score to confirm a deciding set won in sudden death.
 *
 * @param {{set: number, n: number, winner: 0 | 1 | null, starter: 0 | 1}[]} legs
 * @param {boolean} setPlay
 * @param {import('../../lib/pdc-types').TournamentStage} format
 * @param {[number, number]} matchScore
 */
export function scoreLegs(legs, setPlay, format, matchScore) {
  const sets = [0, 0];
  const toWin = Math.ceil((format.numberOfLegsPerSet ?? 5) / 2);
  let tally = [0, 0];
  return legs.map((leg, i) => {
    if (setPlay && leg.set !== legs[i - 1]?.set) tally = [0, 0];
    const { winner } = leg;
    const next = legs[i + 1];
    if (winner != null) {
      tally[winner]++;
      if (setPlay && next?.set !== leg.set) {
        const deciding = format.twoClearLegsToWin && leg.set === format.numberOfSets;
        const reachedTarget = tally[winner] >= toWin;
        const wonByFormat = reachedTarget && (!deciding || tally[winner] - tally[1 - winner] >= 2);
        const confirmed = reachedTarget && matchScore[winner] > sets[winner] && sets[0] + sets[1] === leg.set - 1;
        if (next?.set === leg.set + 1 || wonByFormat || confirmed) sets[winner]++;
      }
    }
    return {
      number: setPlay ? `${leg.set}.${leg.n}` : String(leg.n),
      sets: sets.slice(),
      legs: tally.slice(),
      broken: winner != null && winner !== leg.starter,
    };
  });
}
