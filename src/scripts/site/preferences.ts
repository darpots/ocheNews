// The visitor's settings: colour theme (footer and More sheet) and keeping a phone's screen on.

// Theme: 'auto' (the device's setting, the default), 'light' or 'dark'. <html data-theme> always
// holds the one in use (set before first paint in Layout.astro).
type Pref = 'auto' | 'light' | 'dark';
const prefNow = (): Pref => {
  try {
    const v = localStorage.getItem('oche-theme');
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
};
const deviceLight = matchMedia('(prefers-color-scheme: light)');
const resolve = (p: Pref) => (document.documentElement.classList.contains('oche-v2') ? 'dark' : p === 'auto' ? (deviceLight.matches ? 'light' : 'dark') : p);
const apply = () => {
  document.documentElement.dataset.theme = resolve(prefNow());
};
const markTheme = () => {
  document.querySelectorAll<HTMLButtonElement>('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === prefNow())));
  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach(b => b.setAttribute('aria-pressed', String(resolve(prefNow()) === 'light')));
};
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme-set], [data-theme-toggle]');
  if (!b) return;
  const pref = b.dataset.themeSet ?? (document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  try {
    if (pref === 'auto') localStorage.removeItem('oche-theme');
    else localStorage.setItem('oche-theme', pref);
  } catch {
    /* private mode */
  }
  apply();
  markTheme();
});
// On Auto, follow the device when it switches (sunset, a control-centre toggle).
deviceLight.addEventListener('change', () => {
  if (prefNow() === 'auto') apply();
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
  const mark = () => {
    document
      .querySelectorAll<HTMLButtonElement>('[data-awake-set]')
      .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.awakeSet === (want() ? 'on' : 'off'))));
    // The live bar's one-tap switch.
    document.querySelectorAll<HTMLButtonElement>('[data-awake-toggle]').forEach(b => b.setAttribute('aria-pressed', String(want())));
  };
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
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-awake-set], [data-awake-toggle]');
    if (!b) return;
    try {
      localStorage.setItem('oche-awake', b.dataset.awakeSet || (want() ? 'off' : 'on'));
    } catch {
      /* private mode */
    }
    mark();
    if (want()) hold();
    else drop();
  });
  // Not supported here (or not a phone): no switch to show.
  const hide = () =>
    document.querySelectorAll<HTMLElement>('.awake-set, [data-awake-toggle]').forEach(x => {
      x.hidden = !wl || !phone;
    });
  document.addEventListener('astro:page-load', hide);
})();
// The router swaps <html> attributes on navigation: keep the chosen theme.
document.addEventListener('astro:after-swap', apply);

export {}; // a module, so its names stay private to it
