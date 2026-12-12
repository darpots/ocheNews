// Browser script for /calendar (moved out of the page so it can be checked and tested on its own).

function init() {
  const root = document.getElementById('months');
  if (!root) return;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date())
      .map(x => [x.type, x.value]),
  );
  const today = `${p.year}-${p.month}-${p.day}`;
  const status = (cards: HTMLElement[]) => {
    for (const c of cards) {
      const { start = '', end = '' } = c.dataset;
      const s = c.querySelector<HTMLElement>('[data-status]');
      const set = (cls: string, txt: string) => {
        if (s) {
          s.className = cls;
          s.textContent = txt;
        }
      };
      c.classList.remove('live', 'past');
      if (start <= today && end >= today) {
        c.classList.add('live');
        set('status live-dot', 'On now');
      } else if (end < today) {
        c.classList.add('past');
        set('status done', 'Completed');
      } else {
        const days = Math.round((Date.parse(start) - Date.parse(today)) / 864e5);
        set('status soon', days === 1 ? 'Tomorrow' : `In ${days} days`);
        if (days <= 60) c.style.setProperty('--soon', String(1 - days / 60));
      }
    }
  };
  status([...root.querySelectorAll<HTMLElement>('.ev')]);

  let filter = 'all';
  const apply = (scope: ParentNode = root) => {
    for (const c of scope.querySelectorAll<HTMLElement>('.ev')) {
      const hide = !(filter === 'all' || c.dataset.kind === filter);
      if (c.hidden !== hide) c.hidden = hide;
    }
    const ms = scope instanceof HTMLElement && scope.matches('.month') ? [scope] : [...scope.querySelectorAll<HTMLElement>('.month')];
    ms.forEach(m => {
      const hide = !m.querySelector('.ev:not([hidden])');
      if (m.hidden !== hide) m.hidden = hide;
    });
    document.getElementById('none')!.hidden = !!root.querySelector('.ev:not([hidden])');
    scope.querySelectorAll('[data-reveal]:not(.in)').forEach(el => el.classList.add('in'));
  };
  // Months off screen skip rendering (content-visibility), so the browser doesn't
  // lay out and paint two years of cards: above all when leaving the page, as the
  // page transition paints the whole page. Each keeps the height it was measured at,
  // so nothing moves when it comes back on screen (Safari has no scroll anchoring).
  // Months on screen are left alone: Chrome counts their cards being drawn again as the
  // page moving (a layout shift, which Google's page-speed score penalises).
  const rest = (ms: HTMLElement[]) => {
    const hs = ms.map(m => m.offsetHeight);
    const rects = ms.map(m => m.getBoundingClientRect());
    ms.forEach((m, i) => {
      const near = rects[i].bottom > -innerHeight && rects[i].top < innerHeight * 2;
      if (hs[i] && !near) {
        m.style.containIntrinsicSize = `auto ${hs[i]}px`;
        m.style.contentVisibility = 'auto';
      }
    });
  };
  const wake = () =>
    root.querySelectorAll<HTMLElement>('.month').forEach(m => {
      m.style.contentVisibility = '';
    });
  const later = (window as any).requestIdleCallback || ((f: (d?: any) => void) => setTimeout(f, 50));
  // The past months' pictures load as they come near the screen (they're in the page
  // without a src, so they don't compete with the opening view's pictures).
  const io = new IntersectionObserver(
    es =>
      es.forEach(e => {
        if (!e.isIntersecting) return;
        const i = e.target as HTMLImageElement;
        i.src = i.dataset.src!;
        i.removeAttribute('data-src');
        io.unobserve(i);
      }),
    { rootMargin: '900px 0px' },
  );
  root.querySelectorAll<HTMLImageElement>('img[data-src]').forEach(i => io.observe(i));
  // Which channel is chosen, in words, with a way back to every event.
  const CHANNEL: Record<string, string> = { sky: 'Sky Sports', itv: 'ITV', pdctv: 'European Tour (PDCTV)' };
  const say = () => {
    const box = document.getElementById('fstatus');
    if (!box) return;
    if (filter === 'all') {
      box.textContent = 'Showing every event. Tap a channel to see only its events.';
      return;
    }
    const n = root.querySelectorAll(`.ev[data-kind="${filter}"]`).length;
    box.innerHTML = `Showing <b>${CHANNEL[filter] ?? filter}</b> only: ${n} event${n === 1 ? '' : 's'}.<button type="button" data-show-all>Show all events</button>`;
    box
      .querySelector<HTMLButtonElement>('[data-show-all]')!
      .addEventListener('click', () => document.querySelector<HTMLButtonElement>('[data-filter="all"]')?.click());
  };
  // Phones: a floating Filter button whenever the filter is off screen, saying what is chosen.
  const jump = document.getElementById('fjump');
  const controls = document.querySelector<HTMLElement>('.controls');
  if (jump && controls) {
    const seen = new IntersectionObserver(([e]) => (jump.hidden = e.isIntersecting));
    seen.observe(controls);
    jump.onclick = () => controls.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    document.addEventListener('astro:before-swap', () => seen.disconnect(), { once: true });
  }
  const showChoice = () => {
    const now = document.getElementById('fjump-now');
    if (now) now.textContent = filter === 'all' ? 'All events' : (CHANNEL[filter] ?? filter);
  };
  document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b =>
    b.addEventListener('click', () => {
      filter = b.dataset.filter!;
      document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      say();
      showChoice();
      wake();
      apply();
      rest([...root.querySelectorAll<HTMLElement>('.month')]); // heights change with the filter
    }),
  );
  apply();
  // Placed again now the page's styles are in: arriving by an in-site link, the inline
  // script ran while the page was being swapped in, before the cards had their sizes.
  // Not when going back or forward, where the browser puts the reader back where they were.
  const w = window as any;
  if (w.calendarOpening && lastNav !== 'traverse') w.calendarOpen?.();
  w.calendarOpening = false;
  // After the first paint, while the reader looks at what's here.
  requestAnimationFrame(() => later(() => rest([...root.querySelectorAll<HTMLElement>('.month')]), { timeout: 1500 }));
}
// How the reader arrived: 'traverse' is the back or forward button.
let lastNav = '';
document.addEventListener('astro:before-preparation', e => {
  lastNav = (e as any).navigationType || '';
});
document.addEventListener('astro:page-load', init);

export {}; // a module, so its names stay private to it
