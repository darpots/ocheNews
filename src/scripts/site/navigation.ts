// Site navigation: the sliding pill under the menu, dropdown placement, the phone tab bar
// and Play sheet, scroll-reveal, and the header height for sticky elements.

const keyFor = (path: string) => {
  const p = path.replace(/\/$/, '') || '/';
  if (p === '/') return 'home';
  const [, a, b] = p.split('/');
  if (a === 'tournament') return b === document.querySelector<HTMLElement>('.top nav')?.dataset.current ? 'matches' : 'calendar';
  // Stats and Records sit under Rankings; races, Q-School and the Worlds hub under Events (the calendar); My Oche under Play.
  if (['players', 'stats', 'records', 'h2h'].includes(a)) return 'rankings';
  if (['races', 'q-school', 'world-championship'].includes(a)) return 'calendar';
  if (a === 'my') return 'play';
  return a;
};
// The header is persisted across page swaps, and re-inserting it cancels
// CSS transitions, so the slide is driven with the Web Animations API
// after each swap, starting from where the pill was before navigation.
let last: { x: number; w: number } | null = null;
function setOn(key: string) {
  // Phones: the Play tab (data-tab="more") lights up on Play pages.
  document
    .querySelectorAll<HTMLElement>('.tabbar .tab[data-tab]')
    .forEach(a =>
      a.classList.toggle('on', a.dataset.tab === key || (a.dataset.tab === 'rankings' && key === 'stats') || (a.dataset.tab === 'more' && key === 'play')),
    );
  document.querySelectorAll<HTMLAnchorElement>('.top a.nav').forEach(a => {
    const on = a.dataset.nav === key;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}
function movePill(key: string, animate = true) {
  const pill = document.querySelector<HTMLElement>('.top nav .pill');
  const a = document.querySelector<HTMLAnchorElement>(`.top a.nav[data-nav="${key}"]`);
  setOn(key);
  if (!pill) return;
  if (!a) {
    pill.style.opacity = '0';
    last = null;
    return;
  }
  // A section with a menu: the pill covers the link and its arrow, so the highlight sits centred on both.
  const btn = a.classList.contains('has-dd') ? a.parentElement?.querySelector<HTMLElement>('.dd-btn') : null;
  const to = { x: a.offsetLeft, w: btn ? btn.offsetLeft + btn.offsetWidth + 4 - a.offsetLeft : a.offsetWidth };
  pill.style.transition = 'none';
  pill.style.width = to.w + 'px';
  pill.style.transform = `translateX(${to.x}px)`;
  const appear = pill.style.opacity !== '1';
  pill.style.opacity = '1';
  pill.parentElement?.classList.add('ready');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (animate && !reduce && last && (last.x !== to.x || last.w !== to.w)) {
    pill.animate(
      [
        { transform: `translateX(${last.x}px)`, width: `${last.w}px` },
        { transform: `translateX(${to.x + (to.x > last.x ? 6 : -6)}px)`, width: `${to.w}px`, offset: 0.7 },
        { transform: `translateX(${to.x}px)`, width: `${to.w}px` },
      ],
      { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    pill.animate([{ scale: '1 1' }, { scale: '1.06 .84', offset: 0.35 }, { scale: '1 1' }], { duration: 520, easing: 'ease-out' });
  } else if (appear && !reduce) {
    pill.animate(
      [
        { opacity: 0, scale: '.9' },
        { opacity: 1, scale: '1' },
      ],
      { duration: 300, easing: 'ease-out' },
    );
  }
  last = to;
}
function init() {
  const io = new IntersectionObserver(
    entries => {
      for (const e of entries)
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
    },
    { rootMargin: '0px 0px 25% 0px' },
  );
  document.querySelectorAll('[data-reveal]:not(.in)').forEach(el => io.observe(el));
  movePill(keyFor(location.pathname));
  placeMenus();
}
document.addEventListener('astro:page-load', init);
// Highlight the chosen link straight away; the pill slides once the page swaps.
document.addEventListener('astro:before-preparation', e => setOn(keyFor((e as any).to.pathname)));
window.addEventListener('resize', () => {
  movePill(keyFor(location.pathname), false);
  placeMenus();
});
// Dropdowns sit under their own link, kept inside the menu's width.
function placeMenus() {
  const navEl = document.querySelector<HTMLElement>('.top nav');
  if (!navEl) return;
  navEl.querySelectorAll<HTMLElement>('.dd').forEach(dd => {
    const a = dd.querySelector<HTMLElement>('a.nav')!,
      panel = dd.querySelector<HTMLElement>('.dd-panel')!;
    panel.style.left = `${Math.max(0, Math.min(a.offsetLeft - 12, navEl.clientWidth - panel.offsetWidth))}px`;
  });
}
// Dropdowns from the keyboard: the arrow button beside each link opens its menu (hover opens it too).
// Closed menus are hidden, so their links stay out of the Tab order. Esc, a click elsewhere,
// tabbing out or picking a link closes it.
const closeMenus = (except?: Element | null) =>
  document.querySelectorAll<HTMLElement>('.top .dd.open').forEach(dd => {
    if (dd === except) return;
    dd.classList.remove('open');
    dd.querySelector('.dd-btn')?.setAttribute('aria-expanded', 'false');
  });
document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const btn = t.closest<HTMLButtonElement>('.dd-btn');
  if (btn) {
    const dd = btn.closest<HTMLElement>('.dd')!;
    const open = !dd.classList.contains('open');
    closeMenus(dd);
    dd.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    return;
  }
  if (t.closest('.dd-panel a') || !t.closest('.top .dd')) closeMenus();
});
// Arrow keys in a menu: Down on the arrow button opens it at the first link; Up/Down move
// through the links, Home/End jump to the ends.
document.addEventListener('keydown', e => {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const el = document.activeElement as HTMLElement | null;
  const dd = el?.closest<HTMLElement>('.top .dd');
  if (!dd) return;
  const links = [...dd.querySelectorAll<HTMLAnchorElement>('.dd-panel a')];
  if (!links.length) return;
  const onBtn = el!.classList.contains('dd-btn');
  if (onBtn && e.key !== 'ArrowDown') return;
  e.preventDefault();
  if (onBtn) {
    closeMenus(dd);
    dd.classList.add('open');
    el!.setAttribute('aria-expanded', 'true');
    links[0].focus();
    return;
  }
  const i = links.indexOf(el as HTMLAnchorElement);
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
  links[n].focus();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const dd = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.top .dd.open');
  if (!dd) return;
  closeMenus();
  dd.querySelector<HTMLElement>('.dd-btn')?.focus();
});
document.addEventListener('focusout', e => {
  const dd = (e.target as HTMLElement).closest?.('.top .dd.open');
  if (dd && !dd.contains(e.relatedTarget as Node | null)) closeMenus();
});
document.addEventListener('astro:before-preparation', () => closeMenus());

// ---- Play sheet (phones) ----
document.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const sheet = document.getElementById('more') as HTMLDialogElement | null;
  if (!sheet) return;
  if (t.closest('[data-open-more]')) {
    e.preventDefault();
    sheet.showModal();
    return;
  }
  if (t === sheet || t.closest('[data-close-more]') || t.closest('.more-links a') || t.closest('.more [data-open-search]')) sheet.close();
});
document.addEventListener('astro:before-preparation', () => (document.getElementById('more') as HTMLDialogElement | null)?.close());

// Expose the header height (it grows when the live bar shows) for sticky elements.
const hdr = document.querySelector<HTMLElement>('header.top');
if (hdr) new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${hdr.offsetHeight}px`)).observe(hdr);

export {}; // a module, so its names stay private to it
