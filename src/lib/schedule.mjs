export const compareStart = (a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.order ?? 0) - (b.order ?? 0);

export function resultWinner(f) {
  if (f.status !== 'result') return null;
  if (f.winner) return f.winner;
  if (f.s1 == null || f.s2 == null) return null;
  const difference = f.s1 - f.s2;
  return difference > 0 ? f.p1?.id : difference < 0 ? f.p2?.id : null;
}

/** A partial refresh can omit a played fixture or still list it as pending. */
export function retainScheduleResults(stages, previous) {
  const fixtures = new Map(stages.flatMap(s => s.fixtures.map(f => [f.id, f])));
  for (const stage of previous) {
    for (const result of stage.fixtures) {
      if (result.status !== 'result') continue;
      const fresh = fixtures.get(result.id);
      if (!fresh) {
        let target = stages.find(s => s.name === stage.name && s.round === stage.round);
        if (!target) {
          target = { ...stage, fixtures: [] };
          stages.push(target);
        }
        const retained = { ...result };
        target.fixtures.push(retained);
        fixtures.set(result.id, retained);
      } else {
        const confirmed = fresh.status === 'result';
        Object.assign(fresh, {
          status: 'result',
          date: (confirmed && fresh.date) || result.date,
          time: (confirmed && fresh.time) || result.time,
          order: (confirmed ? fresh.order : null) ?? result.order,
          p1: confirmed ? (fresh.p1 ?? result.p1) : (result.p1 ?? fresh.p1),
          p2: confirmed ? (fresh.p2 ?? result.p2) : (result.p2 ?? fresh.p2),
          s1: (confirmed ? fresh.s1 : null) ?? result.s1,
          s2: (confirmed ? fresh.s2 : null) ?? result.s2,
          winner: (confirmed ? resultWinner(fresh) : null) ?? resultWinner(result),
        });
      }
    }
  }
}
