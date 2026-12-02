// Browser script for /play/checkout (moved out of the page so it can be checked and tested on its own).
import { checkout } from '../../lib/checkout.mjs';
import { setText } from '../../lib/morph.mjs';
type Dart = { label: string; v: number; dbl: boolean };
function init() {
  const pad = document.getElementById('c-pad');
  if (!pad) return;
  const $ = (id: string) => document.getElementById(id)!;
  let mod = 'S',
    left = 0,
    darts: Dart[] = [],
    done = 0,
    running = false,
    ends = 0,
    timer = 0;
  let best = 0;
  try {
    best = Number(localStorage.getItem('oche:checkout-best') || 0);
  } catch {
    /* private mode */
  }
  $('c-best').textContent = String(best);
  // Scores with a three-dart finish (no bogey numbers).
  const pool = Array.from({ length: 169 }, (_, i) => i + 2).filter(n => checkout(n));
  const next = () => {
    // Mostly the big finishes people practise, some low ones for variety.
    const big = pool.filter(n => n >= 61);
    left = Math.random() < 0.75 ? big[Math.floor(Math.random() * big.length)] : pool[Math.floor(Math.random() * pool.length)];
    darts = [];
    draw();
  };
  const sum = () => darts.reduce((s, d) => s + d.v, 0);
  function draw(msg = '') {
    $('c-left').textContent = running || left ? String(left - sum()) : '–';
    $('c-route').innerHTML = [0, 1, 2].map(i => `<span class="${darts[i] ? 'on' : ''}">${darts[i]?.label ?? ''}</span>`).join('');
    if (msg) $('c-msg').innerHTML = msg;
  }
  function throwDart(d: Dart) {
    if (!running || darts.length >= 3) return;
    darts.push(d);
    const rem = left - sum();
    if (rem === 0 && d.dbl) {
      done++;
      $('c-done').textContent = String(done);
      const pro = checkout(left)!.join(' ');
      const mine = darts.map(x => x.label).join(' ');
      draw(mine === pro ? `Textbook. <b>${mine}</b>` : `Checked out with <b>${mine}</b>. The usual route: ${pro}`);
      setTimeout(next, 700);
    } else if (rem <= 1 || darts.length === 3) {
      draw(`Bust! ${left} goes ${checkout(left)!.join(' ')}`);
      setTimeout(next, 1100);
    } else draw();
  }
  pad.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.mod) {
      mod = b.dataset.mod;
      pad.querySelectorAll('[data-mod]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      return;
    }
    if (b.dataset.n) {
      const n = Number(b.dataset.n),
        m = mod === 'T' ? 3 : mod === 'D' ? 2 : 1;
      throwDart({ label: `${mod === 'S' ? '' : mod}${n}`, v: n * m, dbl: mod === 'D' });
      mod = 'S';
      pad.querySelectorAll('[data-mod]').forEach(x => x.setAttribute('aria-pressed', String((x as HTMLElement).dataset.mod === 'S')));
    }
    if (b.dataset.bull) throwDart(b.dataset.bull === '50' ? { label: 'Bull', v: 50, dbl: true } : { label: '25', v: 25, dbl: false });
    if (b.id === 'c-undo') {
      darts.pop();
      draw();
    }
    if (b.id === 'c-skip' && running) {
      draw(`${left}: ${checkout(left)!.join(' ')}`);
      next();
    }
  };
  $('c-start').onclick = () => {
    running = true;
    done = 0;
    $('c-done').textContent = '0';
    ends = Date.now() + 60_000;
    ($('c-start') as HTMLButtonElement).disabled = true;
    next();
    draw('Go!');
    clearInterval(timer);
    timer = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
      setText($('c-clock'), `${s}s`); // ticks 4× a second; writes once a second
      if (!s) {
        clearInterval(timer);
        running = false;
        if (done > best) {
          best = done;
          try {
            localStorage.setItem('oche:checkout-best', String(best));
          } catch {
            /* private mode */
          }
          $('c-best').textContent = String(best);
        }
        draw(`Time! <b>${done}</b> checkout${done === 1 ? '' : 's'}${done >= best && done ? ', a new best' : ''}.`);
        ($('c-start') as HTMLButtonElement).disabled = false;
        $('c-start').textContent = 'Go again';
      }
    }, 250);
  };
}
document.addEventListener('astro:page-load', init);
