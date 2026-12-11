import type { FixtureAttributes, Timeline, TimelineAttributes } from '../../lib/pdc-types';

export type TimelineDoc = { data: Timeline } | null;

const FX = 'https://fixtures.darts.web.gc.pdcservices.co.uk/v2/';
export const fixtureUrl = (id: string) => FX + id;

export function matchFormat(a: FixtureAttributes, timeline?: TimelineAttributes) {
  const stage = { ...a.tournamentStage, ...timeline?.stage };
  const setPlay = timeline?.resultMetric === 'sets' || (timeline?.resultMetric !== 'legs' && (stage.numberOfSets ?? 0) > 1);
  return { stage, setPlay };
}

const missingTimelines = new Set<string>();

export async function readTimeline(id: string, set?: number, completed: boolean | Promise<boolean> = false): Promise<TimelineDoc> {
  const url = `${fixtureUrl(id)}/timeline${set == null ? '' : `?setNumber=${set}`}`;
  const key = `oche:missing-timeline:${url}`;
  if (missingTimelines.has(key)) return null;
  try {
    if (sessionStorage.getItem(key)) return null;
  } catch {
    /* storage unavailable */
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 404) {
    if (await completed) {
      missingTimelines.add(key);
      try {
        sessionStorage.setItem(key, '1');
      } catch {
        /* storage unavailable */
      }
    }
    return null;
  }
  if (!response.ok) throw new Error(`Timeline request failed (${response.status})`);
  return response.json();
}

/** The unqualified PDC timeline contains the latest set, even for a finished match. */
export async function completeTimeline(id: string, doc: TimelineDoc, fixture: FixtureAttributes): Promise<TimelineDoc> {
  const timeline = doc?.data.attributes;
  const played = (fixture.participant1Score ?? 0) + (fixture.participant2Score ?? 0);
  if (played < 1) return doc;

  const sets = await Promise.all(
    Array.from({ length: played }, async (_, i) => {
      const set = i + 1;
      const data = timeline?.set === set && timeline.legs?.length ? timeline : (await readTimeline(id, set, true))?.data.attributes;
      if (data?.set !== set) return [];
      return (data.legs || []).map(leg => {
        // The official feed can retain superseded copies of a visit with older order values.
        const visits = new Map<string | number, (typeof leg.visits)[number]>();
        for (const visit of (leg.visits || []).slice().sort((a, b) => a.order - b.order)) {
          visits.set(visit.visitNumber == null ? visit.order : `${visit.isParticipant1}:${visit.visitNumber}`, visit);
        }
        return { ...leg, setNumber: set, visits: [...visits.values()] };
      });
    }),
  );
  const legs = sets.flat();
  return { data: { attributes: { ...timeline, legs } } };
}
