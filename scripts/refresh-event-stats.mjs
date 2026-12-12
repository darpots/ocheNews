import { eventStats } from '../src/lib/event-stats.mjs';
import { log, readJson, writeJsonIfChanged } from './lib.mjs';

const data = name => new URL(`../src/data/${name}.json`, import.meta.url).pathname;
const [{ tournament }, race, elo] = await Promise.all([readJson(data('tournament'), {}), readJson(data('live-race'), null), readJson(data('elo'), null)]);

if (tournament?.id && tournament.stages?.some(stage => stage.fixtures.some(fixture => fixture.status === 'result'))) {
  const out = data(`event-stats/${tournament.id}`);
  const archived = await readJson(out, null);
  const changed = await writeJsonIfChanged(out, eventStats(tournament, { race, elo, archived }));
  log(`event stats: ${tournament.name} (${changed ? 'updated' : 'unchanged'})`);
}
