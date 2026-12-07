// Q-School Tour Card tracker (PDC rules 5.1–5.3). Each Final Stage day the last
// two players standing win Tour Cards and drop out of the rest of the week; the
// other cards go down the Q-School Ranking: one point per Final Stage win from the
// Last 128 on (two for a Last 64 win after a bye into that round).

const SCHOOLS = [
  { key: 'uk', name: 'UK & Ireland', test: /uk|ire/i },
  { key: 'eu', name: 'Europe', test: /europe/i },
];

const player = p => ({ id: p.id, name: p.name, country: p.country ?? null });

/**
 * The tracker for one season from normalised tournament details
 * (normaliseTournament). 2026 had one event per day ("Stage 2 Day 4"); a school
 * that is one event is split by match date, its last four days the Final Stage.
 * @param {number} season
 * @param {any[]} events
 */
export function qschoolSummary(season, events) {
  const schools = SCHOOLS.map(s => {
    const mine = events.filter(e => s.test.test(e.fullName || e.name));
    // Every fixture tagged with its round size (fixtures in the stage that day).
    const byDay = new Map();
    let first = false;
    for (const e of mine) {
      const name = e.fullName || e.name;
      if (/stage 1/i.test(name)) {
        first = true;
        continue;
      }
      for (const st of e.stages) {
        for (const f of st.fixtures) {
          if (!f.date) continue;
          if (!byDay.has(f.date)) byDay.set(f.date, []);
          byDay.get(f.date).push({ ...f, stage: st.name, round: st.round, eventId: e.id });
        }
      }
    }
    let dates = [...byDay.keys()].sort();
    if (!first && dates.length > 4) dates = dates.slice(-4);
    const cards = [];
    const points = new Map();
    const days = dates.map((date, i) => {
      const fx = byDay.get(date);
      const rounds = [...new Set(fx.map(f => f.round))].sort((a, b) => a - b);
      const last = fx.filter(f => f.round === rounds[0]);
      const won = [];
      if (last.length === 1) for (const p of [last[0].p1, last[0].p2]) if (p) won.push(player(p));
      if (last.length === 2)
        for (const f of last) {
          const p = f.winner && [f.p1, f.p2].find(x => x?.id === f.winner);
          if (p) won.push(player(p));
        }
      cards.push(...won.map(p => ({ ...p, day: i + 1 })));
      // Points: every win; a Last 64 win after a bye (no Last 128 match that day) counts twice.
      const top = rounds[rounds.length - 1];
      const opening = fx.filter(f => f.round === top);
      const playedOpening = new Set(opening.flatMap(f => [f.p1?.id, f.p2?.id]));
      for (const f of fx) {
        if (f.status !== 'result' || !f.winner) continue;
        const p = [f.p1, f.p2].find(x => x?.id === f.winner);
        if (!p) continue;
        const bye = opening.length === 64 && f.round === top - 1 && !playedOpening.has(p.id);
        const row = points.get(p.id) ?? { ...player(p), pts: 0 };
        row.pts += bye ? 2 : 1;
        points.set(p.id, row);
      }
      return { day: i + 1, date, played: fx.some(f => f.status === 'result'), cards: won, eventId: fx[0].eventId };
    });
    const carded = new Set(cards.map(c => c.id));
    // Card winners leave the list; tied players share a position.
    const ranking = [...points.values()]
      .filter(p => !carded.has(p.id))
      .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name))
      .slice(0, 60);
    ranking.forEach((r, i) => (r.pos = i && ranking[i - 1].pts === r.pts ? ranking[i - 1].pos : i + 1));
    return { key: s.key, name: s.name, eventIds: mine.map(e => e.id), days, cards, ranking };
  });
  return { season, schools };
}
