// The site's clock: starts the scheduled jobs on time. GitHub's own schedules run
// hours late on this repository, and the outside scheduler that used to start them
// needed a personal token that expires. This runs inside GitHub Actions for just
// under six hours, uses the job's own GITHUB_TOKEN (nothing to renew), and the
// workflow starts the next clock as it finishes.
//
// Every minute it works out, for each job, the latest time it was due (UK time).
// Within 20 minutes of that, if the job hasn't started since, it starts it. That
// makes it safe to restart at any moment: a slot is never run twice or missed.
// Usage (in .github/workflows/clock.yml): node scripts/clock.mjs --minutes=350
export const JOBS = [
  { file: 'refresh-data.yml', every: 'hour', minute: 7 },
  { file: 'refresh-players.yml', every: 'day', hour: 4, minute: 40 },
  { file: 'news.yml', every: 'day', hour: 3, minute: 30 },
  { file: 'refresh-photos.yml', every: 'week', weekday: 1, hour: 3, minute: 15 },
  { file: 'news-quality.yml', every: 'week', weekday: 1, hour: 8, minute: 0 },
  // The live site, after the morning news and data jobs, and again in the evening.
  { file: 'site-check.yml', every: 'day', hour: 7, minute: 15 },
  { file: 'site-check.yml', every: 'day', hour: 19, minute: 45 },
];
const WINDOW_MS = 20 * 60e3;

/** UK wall-clock parts of a moment. */
function uk(ms) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(ms))
      .map(x => [x.type, x.value]),
  );
  return { ...p, hour: +p.hour, minute: +p.minute, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}

/** The latest moment at or before `now` when the job was due (searching back minute by minute, up to a week). */
export function lastDue(job, now) {
  let t = Math.floor(now / 60e3) * 60e3;
  for (let i = 0; i < 7 * 24 * 60 + 60; i++, t -= 60e3) {
    const u = uk(t);
    if (u.minute !== job.minute) continue;
    if (job.every === 'hour') return t;
    if (u.hour !== job.hour) continue;
    if (job.every === 'day' || u.weekday === job.weekday) return t;
  }
  return null;
}

async function gh(path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(init.headers || {}),
    },
  });
  if (!res.ok && res.status !== 204) throw new Error(`${init.method || 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function tick(now, done) {
  for (const job of JOBS) {
    const due = lastDue(job, now);
    const key = `${job.file}@${job.hour ?? ''}`;
    if (due == null || now - due > WINDOW_MS || done.get(key) === due) continue;
    // Started since it was due (by an earlier clock, GitHub's schedule or a person)? Then it's done.
    const runs = await gh(`/actions/workflows/${job.file}/runs?per_page=5&created=${encodeURIComponent('>=' + new Date(due - 60e3).toISOString())}`);
    if (runs.total_count > 0) {
      done.set(key, due);
      continue;
    }
    await gh(`/actions/workflows/${job.file}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
    done.set(key, due);
    console.log(`${new Date(now).toISOString()} started ${job.file} (due ${new Date(due).toISOString()})`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const minutes = Number(process.argv.find(a => a.startsWith('--minutes='))?.slice(10) || 350);
  const end = Date.now() + minutes * 60e3;
  const done = new Map();
  console.log(`clock running until ${new Date(end).toISOString()}`);
  while (Date.now() < end) {
    try {
      await tick(Date.now(), done);
    } catch (e) {
      console.warn(`tick failed: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 60e3 - (Date.now() % 60e3) + 2e3));
  }
}
