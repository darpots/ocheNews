// The header's TV sync button label, shared by the page shell (first paint, read straight from
// storage so the TV-sync code needn't load) and tv-sync.ts (after the dialog's first use).
// Phones show "TV" (" sync" is visually hidden but stays in the button's name); a delay shows "TV +5s".
// Same key and limits as lib/tv-delay.mjs.
const TV_DELAY_KEY = 'oche-tv-delay';

export function savedTvDelay(): number {
  try {
    return Math.max(0, Math.min(180_000, Number(localStorage.getItem(TV_DELAY_KEY)) || 0));
  } catch {
    return 0;
  }
}

export function paintTvButton(ms: number) {
  const btn = document.getElementById('tvs-btn');
  const label = btn?.querySelector('[data-tvs-label]');
  if (!btn || !label) return;
  const s = Math.round(ms / 1000);
  const html = s ? `TV +${s}s` : 'TV<span class="tool__more"> sync</span>';
  if (label.innerHTML !== html) label.innerHTML = html;
  btn.classList.toggle('on', !!s);
}
