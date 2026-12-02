// The visitor's settings: colour theme (footer and Play sheet) and keeping a phone's screen on.

const themeNow = () => {
  try {
    return localStorage.getItem('oche-theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};
const markTheme = () =>
  document.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === themeNow())));
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme-set]');
  if (!b) return;
  const v = b.dataset.themeSet!;
  try {
    localStorage.setItem('oche-theme', v);
  } catch {
    /* private mode */
  }
  document.documentElement.dataset.theme = v;
  markTheme();
});
document.addEventListener('astro:page-load', markTheme);
// ---- Keep the screen on (phones): a screen wake lock while the site is on screen ----
// On by default on phones, switchable in the Play sheet. The browser drops the lock
// whenever the page is hidden (another app, the phone locked), so it's asked for
// again each time the page comes back; Safari may want a tap first, so a tap also asks.
(() => {
  const wl = (navigator as any).wakeLock;
  const phone = matchMedia('(pointer: coarse) and (hover: none)').matches;
  const want = () => {
    try {
      return localStorage.getItem('oche-awake') !== 'off';
    } catch {
      return true;
    }
  };
  const mark = () =>
    document
      .querySelectorAll<HTMLButtonElement>('[data-awake-set]')
      .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.awakeSet === (want() ? 'on' : 'off'))));
  let lock: any = null;
  const hold = async () => {
    if (!wl || !phone || !want() || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
    try {
      lock = await wl.request('screen');
    } catch {
      lock = null; /* refused (low battery, no tap yet): tried again later */
    }
  };
  const drop = () => {
    lock?.release?.().catch(() => {});
    lock = null;
  };
  document.addEventListener('visibilitychange', hold);
  document.addEventListener('pointerdown', hold, { passive: true });
  document.addEventListener('astro:page-load', () => {
    mark();
    hold();
  });
  document.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-awake-set]');
    if (!b) return;
    try {
      localStorage.setItem('oche-awake', b.dataset.awakeSet!);
    } catch {
      /* private mode */
    }
    mark();
    if (want()) hold();
    else drop();
  });
  // Not supported here (or not a phone): no switch to show.
  const hide = () =>
    document.querySelectorAll<HTMLElement>('.awake-set').forEach(x => {
      x.hidden = !wl || !phone;
    });
  document.addEventListener('astro:page-load', hide);
})();
// The router swaps <html> attributes on navigation: keep the chosen theme.
document.addEventListener('astro:after-swap', () => {
  document.documentElement.dataset.theme = themeNow();
});

export {}; // a module, so its names stay private to it
