// When the daily player refresh has too many gaps to write its totals (used by
// refresh-players.mjs; kept apart so it can be tested).
// A few failed match fetches out of thousands are retried next run and barely move a
// season average; more than that, or a whole tournament missing, makes totals wrong.
export const MAX_STATS_FAILED = 5;
export const MAX_STATS_FAILED_SHARE = 0.02;

/**
 * Problems that should stop the totals being written ([] when the data is complete enough).
 * @param {{ tourFailed?: string[], statsFailed?: number, statsTried?: number }} input
 * @returns {string[]}
 */
export function completenessProblems({ tourFailed = [], statsFailed = 0, statsTried = 0 }) {
  const out = [];
  if (tourFailed.length) out.push(`${tourFailed.length} tournament(s) could not be fetched and have no cached results: ${tourFailed.slice(0, 5).join(', ')}`);
  if (statsFailed > Math.max(MAX_STATS_FAILED, statsTried * MAX_STATS_FAILED_SHARE))
    out.push(`${statsFailed} of ${statsTried} match stats could not be fetched`);
  return out;
}
