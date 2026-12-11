// TV sync (in the live bar): hold live scores back so they land as the viewer sees them on TV.
import { getDelay, setDelay, syncToTv, canSync, onDelayTick } from '../../lib/tv-delay.mjs';

(() => {
  const btn = document.getElementById('tvs-btn'),
    pop = document.getElementById('tvs-pop');
  if (!btn || !pop) return;
  const dialog = pop instanceof HTMLDialogElement ? pop : null;
  const triggerLabel = btn.querySelector('[data-tvs-label]') ?? btn;
  const tip = document.getElementById('tvs-tip')!,
    now = document.getElementById('tvs-now')!;
  const label = () => {
    const s = Math.round(getDelay() / 1000);
    triggerLabel.textContent = s ? `TV +${s}s` : 'TV sync';
    btn.classList.toggle('on', !!s);
    now.textContent = s ? `${s}s behind live` : 'Off';
    pop.querySelectorAll<HTMLButtonElement>('[data-tvs]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.tvs) === s)));
  };
  label();
  let last = getDelay();
  onDelayTick((d: number) => {
    if (d !== last) {
      last = d;
      label();
    }
  });
  const open = (v: boolean) => {
    if (dialog) {
      if (v) dialog.showModal();
      else dialog.close();
    } else pop.hidden = !v;
    btn.setAttribute('aria-expanded', String(v));
    if (v)
      tip.textContent = canSync()
        ? 'Tap it the moment you see the last leg won on TV.'
        : 'Tap it the moment you see a leg won on TV (after the next one finishes here).';
  };
  dialog?.addEventListener('close', () => btn.setAttribute('aria-expanded', 'false'));
  btn.addEventListener('click', e => {
    e.stopPropagation();
    open(dialog ? !dialog.open : pop.hidden);
  });
  document.addEventListener('click', e => {
    if (!dialog && !pop.hidden && !pop.contains(e.target as Node) && e.target !== btn) open(false);
  });
  pop.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const v = t.closest<HTMLElement>('[data-tvs]'),
      st = t.closest<HTMLElement>('[data-tvs-step]');
    if (v) setDelay(Number(v.dataset.tvs) * 1000);
    else if (st) setDelay(Math.max(0, getDelay() + Number(st.dataset.tvsStep) * 1000));
    else if (t.closest('#tvs-sync')) {
      const ms = syncToTv();
      tip.textContent =
        ms == null
          ? 'No leg has finished since you opened the page. Wait for the next one, then tap as it is won on TV.'
          : `Done: scores now run ${Math.round(ms / 1000)}s behind live. Fine-tune below if needed.`;
    }
    label();
  });
})();
