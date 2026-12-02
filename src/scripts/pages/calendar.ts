// Browser script for /calendar (moved out of the page so it can be checked and tested on its own).

let pastHtml: Promise<string> | null = null;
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
  const rest = (ms: HTMLElement[]) => {
    const hs = ms.map(m => m.offsetHeight);
    ms.forEach((m, i) => {
      if (hs[i]) {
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
  // The two years before load in once the page has painted, above what's on screen,
  // without moving it: the view stays on the previous, current and next tournaments.
  const loadPast = async () => {
    if (root.querySelector('#past-months')) return;
    pastHtml ||= fetch('/calendar/past').then(r => r.text());
    const doc = new DOMParser().parseFromString(await pastHtml, 'text/html');
    const block = doc.getElementById('past-months');
    if (!block || root.querySelector('#past-months') || !document.body.contains(root)) return;
    // Its images wait until they come near the screen (inserted far above it, the
    // browser would otherwise fetch them straight away).
    for (const img of block.querySelectorAll('img')) {
      const src = img.getAttribute('src');
      if (src) {
        img.setAttribute('data-src', src);
        img.removeAttribute('src');
      }
    }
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
    const holder = document.createElement('div');
    holder.id = 'past-months';
    root.prepend(holder);
    // A month at a time, newest first, each in its own idle moment, so no single task is long.
    const months = [...block.querySelectorAll<HTMLElement>(':scope > .month')].reverse();
    const step = (deadline?: { timeRemaining(): number }) => {
      do {
        const m = months.shift();
        if (!m || !document.body.contains(root)) return;
        const node = document.importNode(m, true) as HTMLElement;
        node.querySelectorAll('img[data-src]').forEach(i => io.observe(i));
        status([...node.querySelectorAll<HTMLElement>('.ev')]);
        apply(node);
        // Keep what's on screen exactly where it is (Safari doesn't do this by itself).
        const anchor = (holder.nextElementSibling as HTMLElement) || root;
        const before = anchor.getBoundingClientRect().top;
        holder.prepend(node);
        const moved = anchor.getBoundingClientRect().top - before;
        if (moved) window.scrollBy({ top: moved, behavior: 'instant' }); // never animated: the view mustn't move
        rest([node]);
      } while (deadline && deadline.timeRemaining() > 8);
      if (months.length) later(step, { timeout: 1000 });
    };
    later(step, { timeout: 1000 });
  };
  document.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach(b =>
    b.addEventListener('click', () => {
      filter = b.dataset.filter!;
      document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      wake();
      apply();
      rest([...root.querySelectorAll<HTMLElement>('.month')]); // heights change with the filter
    }),
  );
  apply();
  // Arrived by an in-site link (the inline script above ran before the router's scroll reset).
  if (!location.hash && window.scrollY < 40 && !root.querySelector('#past-months')) {
    const m = root.querySelector<HTMLElement>('.month'),
      c = document.querySelector<HTMLElement>('.controls');
    const hdr = document.querySelector('header')?.getBoundingClientRect().bottom || 68;
    if (m)
      window.scrollTo({
        top: m.getBoundingClientRect().top + window.scrollY - hdr - (c && getComputedStyle(c).position === 'sticky' ? c.offsetHeight : 0) - 14,
        behavior: 'instant',
      });
  }
  // After the first paint, while the reader looks at what's here.
  requestAnimationFrame(() =>
    later(
      () => {
        rest([...root.querySelectorAll<HTMLElement>(':scope > .month')]);
        loadPast().catch(() => {});
      },
      { timeout: 1500 },
    ),
  );
}
document.addEventListener('astro:page-load', init);

export {}; // a module, so its names stay private to it
