const number = value => (value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const knownRank = player => ((number(player?.ranking) ?? 0) > 0 ? Number(player.ranking) : Infinity);
const eventName = name =>
  String(name ?? '')
    .trim()
    .replace(/^\d{4}(?:[/-]\d{2,4})?\s+/, '')
    .toLowerCase();
const top = (rows, limit = 10) => rows.sort((a, b) => b.value - a.value).slice(0, limit);
const movers = rows => ({
  gainers: top(
    rows.filter(row => row.value > 0),
    5,
  ),
  losers: rows
    .filter(row => row.value < 0)
    .sort((a, b) => a.value - b.value)
    .slice(0, 5),
});

/**
 * Summarise completed matches. Ranking projections can outlive the current race in the archive.
 * @param {any} tournament
 * @param {{race?: {event?: {id?: string | number}, race?: {id: string | number, pos?: number | null, live?: number | null}[]} | null,
 *   elo?: {players?: {id: string | number, last?: {name?: string, delta?: number} | null}[]} | null,
 *   archived?: {ranking?: ReturnType<typeof movers>} | null}} [sources]
 */
export function eventStats(tournament, { race = null, elo = null, archived = null } = {}) {
  const players = new Map();
  const checkouts = new Map();
  const finishes = [];
  const averages = [];
  const maximums = [];
  const upsets = [];
  // Per player across the event: 180s and match averages.
  const perPlayer = new Map();
  let matches = 0;
  /** @type {number | null} */
  let legs = 0;
  let total180s = 0;
  let counts180 = 0;

  for (const stage of tournament.stages ?? []) {
    for (const fixture of stage.fixtures ?? []) {
      const { id: fixtureId, p1, p2, s1, s2, winner, stats } = fixture;
      for (const player of [p1, p2]) {
        if (player?.id) {
          const { id, name, country, ranking } = player;
          players.set(String(id), { id: String(id), name, country: country ?? null, ranking: number(ranking) });
        }
      }
      if (fixture.status !== 'result') continue;
      matches++;
      const scores = [s1, s2].map(number);
      const legScores = stage.sets ? fixture.legs?.map(number) : scores;
      if (legScores?.length !== 2 || !legScores.every(n => n != null && Number.isInteger(n) && n >= 0)) legs = null;
      else if (legs != null) legs += legScores[0] + legScores[1];

      for (const [index, participant] of [p1, p2].entries()) {
        const opponent = [p2, p1][index];
        if (!participant?.id) continue;
        const player = players.get(String(participant.id));
        const match = {
          player,
          opponent: players.get(String(opponent?.id)) ?? null,
          round: stage.name,
          score: [scores[index], scores[1 - index]],
          fixtureId,
          time: fixture.time ?? null,
        };
        const rank = knownRank(player);
        const otherRank = knownRank(opponent);
        if (String(winner) === player.id && rank > otherRank) {
          upsets.push({ ...match, value: rank === Infinity ? null : rank - otherRank });
        }

        const statsForPlayer = stats?.[index];
        const avg = number(statsForPlayer?.avg);
        const hi = number(statsForPlayer?.hi);
        const t80 = number(statsForPlayer?.t80);
        const totals = perPlayer.get(player.id) ?? { player, t80: 0, t80Matches: 0, avgSum: 0, avgMatches: 0 };
        perPlayer.set(player.id, totals);
        if (avg != null && avg > 0) {
          averages.push({ ...match, value: avg });
          totals.avgSum += avg;
          totals.avgMatches++;
        }
        if (hi != null && hi > 0) finishes.push({ ...match, value: hi });
        if (t80 != null) {
          total180s += t80;
          counts180++;
          totals.t80 += t80;
          totals.t80Matches++;
          if (t80 > 0) maximums.push({ ...match, value: t80 });
        }

        const checkout = checkouts.get(player.id) ?? { player, cs: 0, ca: 0, complete: true, best: null };
        const cs = number(statsForPlayer?.cs);
        const ca = number(statsForPlayer?.ca);
        const co = number(statsForPlayer?.co);
        if (cs != null && ca != null && cs >= 0 && ca >= cs) {
          checkout.cs += cs;
          checkout.ca += ca;
        } else {
          checkout.complete = false;
        }
        if (co != null && (!checkout.best || co > checkout.best.value)) checkout.best = { ...match, value: co, method: 'match' };
        checkouts.set(player.id, checkout);
      }
    }
  }

  const checkoutRows = [...checkouts.values()].flatMap(({ player, cs, ca, complete, best }) => {
    if (!complete) return best ? [best] : [];
    return ca >= 10 ? [{ player, value: (100 * cs) / ca, cs, ca, method: 'event' }] : [];
  });

  // Best event average: players with two or more matches once at least ten have them (early in a
  // knockout everyone has one), else every player; minMatches tells the page which.
  const totalsList = [...perPlayer.values()];
  const minMatches = totalsList.filter(t => t.avgMatches >= 2).length >= 10 ? 2 : 1;
  const eventAverages = totalsList
    .filter(t => t.avgMatches >= minMatches)
    .map(t => ({ player: t.player, value: t.avgSum / t.avgMatches, matches: t.avgMatches }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
  const total180sByPlayer = totalsList
    .filter(t => t.t80 > 0)
    .map(t => ({ player: t.player, value: t.t80, matches: t.t80Matches }))
    .sort((a, b) => b.value - a.value || a.matches - b.matches)
    .slice(0, 10);

  const ranking =
    race?.event?.id != null && String(race.event.id) === String(tournament.id)
      ? movers(
          (race.race ?? []).flatMap(row => {
            const player = players.get(String(row.id));
            const from = number(row.pos);
            const to = number(row.live);
            return player && from != null && to != null && from > 0 && to > 0 ? [{ player, from, to, value: from - to }] : [];
          }),
        )
      : (archived?.ranking ?? movers([]));
  const form = movers(
    (elo?.players ?? []).flatMap(row => {
      const player = players.get(String(row.id));
      const value = number(row.last?.delta);
      return player && value != null && row.last?.name && eventName(row.last.name) === eventName(tournament.name) ? [{ player, value }] : [];
    }),
  );

  return {
    headline: {
      matches,
      legs: matches ? legs : null,
      total180s: counts180 ? total180s : null,
      average: averages.length ? averages.reduce((sum, row) => sum + row.value, 0) / averages.length : null,
      partial180s: counts180 > 0 && counts180 < matches * 2,
      partialAverage: averages.length > 0 && averages.length < matches * 2,
    },
    eventAverages,
    eventAverageMin: minMatches,
    total180sByPlayer,
    finishes: top(finishes),
    averages: top(averages),
    checkouts: top(checkoutRows),
    most180s: top(maximums),
    upsets: upsets
      .sort((a, b) => (a.value == null && b.value == null ? knownRank(a.opponent) - knownRank(b.opponent) : (b.value ?? Infinity) - (a.value ?? Infinity)))
      .slice(0, 5),
    ranking,
    form,
  };
}
