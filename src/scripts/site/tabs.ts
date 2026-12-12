// Keyboard support for every tab set on the site (role="tablist"): Left/Right (and Home/End)
// move between the visible tabs and select them, and only the selected tab is in the Tab order.
// Tab sets that handle their own keys (the home page's day strip) carry data-own-keys.
const tabsOf = (list: Element) => [...list.querySelectorAll<HTMLElement>('[role="tab"]')].filter(t => !t.hidden && t.closest('[role="tablist"]') === list);

function rove(list: Element) {
  const tabs = tabsOf(list);
  const on = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
  tabs.forEach(t => (t.tabIndex = t === on ? 0 : -1));
}

const watched = new WeakSet<Element>();
function wire() {
  document.querySelectorAll('[role="tablist"]:not([data-own-keys])').forEach(list => {
    rove(list);
    if (watched.has(list)) return;
    watched.add(list);
    // Keep the Tab order in step when a page script selects a different tab.
    new MutationObserver(() => rove(list)).observe(list, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'hidden'] });
  });
}

document.addEventListener('keydown', e => {
  const tab = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[role="tab"]');
  const list = tab?.closest('[role="tablist"]');
  if (!tab || !list || list.hasAttribute('data-own-keys') || e.defaultPrevented) return;
  const tabs = tabsOf(list);
  const i = tabs.indexOf(tab);
  const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (next == null || i < 0) return;
  e.preventDefault();
  const t = tabs[(next + tabs.length) % tabs.length];
  t.focus();
  t.click();
});

document.addEventListener('astro:page-load', wire);
// This module can load after the first astro:page-load has already fired: wire the page now too.
wire();

export {}; // a module, so the shell can import it on demand
