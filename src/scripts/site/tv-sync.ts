// TV sync dialog: hold live scores back so they land as the viewer sees them on TV.
// Loaded on the dialog's first opening (the Layout's shell script watches it, however it was
// opened), so pages where nobody opens it never download it.
import { getDelay, setDelay, syncToTv, canSync, onDelayTick } from '../../lib/tv-delay.mjs';
import { paintTvButton } from './tv-label';

const pop = document.getElementById('tvs-pop');
const tip = document.getElementById('tvs-tip');
const now = document.getElementById('tvs-now');

function label() {
  const ms = getDelay();
  const s = Math.round(ms / 1000);
  paintTvButton(ms);
  if (now) now.textContent = s ? `${s}s behind live` : 'Off';
  pop?.querySelectorAll<HTMLButtonElement>('[data-tvs]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.tvs) === s)));
}

/** Called each time the dialog opens. */
export function onOpen() {
  label();
  if (tip)
    tip.textContent = canSync()
      ? 'Tap it the moment you see the last leg won on TV.'
      : 'Tap it the moment you see a leg won on TV (after the next one finishes here).';
}

let last = getDelay();
onDelayTick((d: number) => {
  if (d !== last) {
    last = d;
    label();
  }
});

pop?.addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const v = t.closest<HTMLElement>('[data-tvs]'),
    st = t.closest<HTMLElement>('[data-tvs-step]');
  if (v) setDelay(Number(v.dataset.tvs) * 1000);
  else if (st) setDelay(Math.max(0, getDelay() + Number(st.dataset.tvsStep) * 1000));
  else if (t.closest('#tvs-sync') && tip) {
    const ms = syncToTv();
    tip.textContent =
      ms == null
        ? 'No leg has finished since you opened the page. Wait for the next one, then tap as it is won on TV.'
        : `Done: scores now run ${Math.round(ms / 1000)}s behind live. Fine-tune below if needed.`;
  }
  label();
});
