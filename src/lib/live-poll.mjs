import { ukDate } from './html.mjs';

/** Exponential retry delay with up to 20% downward jitter. */
export function retryDelay(failures, random = Math.random) {
  return Math.round(Math.min(60_000, 8_000 * 2 ** (failures - 1)) * (1 - random() * 0.2));
}

export function fetchLive(url, options = {}) {
  if (typeof document !== 'undefined' && (document.hidden || !navigator.onLine)) {
    return Promise.reject(new Error('Live request paused'));
  }
  return fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
}

/**
 * Run one poll at a time. Return false or throw to retry with backoff.
 * @param {(resumed: boolean) => Promise<boolean | void>} task
 * @param {() => number} interval
 */
export function pollLive(task, interval) {
  let timer;
  let failures = 0;
  let running = false;
  let resumed = false;
  let changed = false;
  let stopped = false;

  const canPoll = () => !stopped && !document.hidden && navigator.onLine;

  async function run() {
    if (running || !canPoll()) return;
    clearTimeout(timer);
    running = true;
    const recovered = resumed;
    resumed = false;
    changed = false;
    try {
      failures = (await task(recovered)) === false ? failures + 1 : 0;
    } catch {
      failures++;
    } finally {
      running = false;
      if (canPoll()) {
        timer = setTimeout(run, resumed ? 0 : failures ? retryDelay(failures) : changed ? 0 : interval());
      }
    }
  }

  const resume = () => {
    if (document.hidden) return;
    resumed = true;
    void run();
  };
  window.addEventListener('online', resume);
  document.addEventListener('visibilitychange', resume);
  void run();
  return {
    refresh: () => {
      if (failures) return;
      changed = true;
      void run();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    },
  };
}

/** Wait until the initial page can paint before loading optional code. */
export async function afterPaint() {
  if (document.readyState !== 'complete') {
    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  }
  await new Promise(resolve => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(resolve, { timeout: 1_000 });
    else requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

const ACTIVE_WINDOW = 30 * 60_000;
const IDLE_TICK = 5 * 60_000;
const londonOffset = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', timeZoneName: 'short' });

/**
 * Milliseconds until the next idle feed check or the opening of the live-score
 * window. Zero means scores should be fetched now. Feed times are UK local.
 * @param {{date?: string, time?: string, status?: string}[]} fixtures
 * @param {number} now
 */
export function idlePollDelay(fixtures, now = Date.now()) {
  const today = ukDate(now);
  let next = Infinity;
  for (const f of fixtures) {
    if (f.status === 'result') continue;
    if (f.status === 'live' && (!f.date || f.date >= today)) return 0;
    // Yesterday's unresolved cards can remain in the public feed.
    if (!f.date || f.date < today || !f.time) continue;
    const starts = Date.parse(`${f.date}T${f.time.slice(0, 5)}:00Z`);
    if (Number.isFinite(starts)) next = Math.min(next, starts);
  }
  if (!Number.isFinite(next)) return IDLE_TICK;
  const zone = londonOffset.formatToParts(next).find(part => part.type === 'timeZoneName')?.value;
  const utcStart = zone === 'BST' ? next - 60 * 60_000 : next;
  return Math.min(IDLE_TICK, Math.max(0, utcStart - now - ACTIVE_WINDOW));
}
