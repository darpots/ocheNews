// Browser script for the Guess the player game on /play (moved out of the page so it can be checked and tested on its own).
import { esc, ukDate } from '../../lib/html.mjs';
const KEY = 'oche:guess';
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
function init() {
  const form = document.getElementById('g-form') as HTMLFormElement | null;
  if (!form) return;
  const { puzzles } = JSON.parse(document.getElementById('g-data')!.textContent!);
  const day = ukDate();
  document.getElementById('g-day')!.textContent = new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  // Same player for everyone today: a hash of the date picks from the list.
  let h = 0;
  for (const c of `oche${day}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const p = puzzles[h % puzzles.length];
  const clues = [
    `Plays for ${p.countryName}`,
    `Averaging ${p.avg.toFixed(2)} over the last 12 months`,
    `${p.titles} title${p.titles === 1 ? '' : 's'} and a ${p.won}–${p.lost} record in the last year`,
    p.age ? `${p.age} years old, throws ${p.hand}-handed` : `Throws ${p.hand}-handed`,
    p.walkOn ? `Walks on to “${p.walkOn}”` : p.darts ? `Throws ${p.darts}` : `Ranked between ${Math.max(1, p.pos - 5)} and ${p.pos + 5}`,
    p.nick ? `Known as “${p.nick}”` : `World number ${p.pos}`,
  ];
  let state: { day: string; tries: string[]; won: boolean; streak: number; best: number; last?: string };
  try {
    state = JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    state = null as any;
  }
  if (!state || state.day !== day) {
    const prev = state;
    const yesterday = new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);
    state = { day, tries: [], won: false, streak: prev && prev.won && prev.day === yesterday ? prev.streak : 0, best: prev?.best || 0 };
  }
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* private mode */
    }
  };
  const img = document.getElementById('g-img') as HTMLImageElement;
  img.src = p.cut;
  const base = p.cut.replace(/-400\.webp$/, '');
  if (base !== p.cut) {
    img.srcset = `${base}-200.webp 200w, ${base}-400.webp 400w, ${base}-800.webp 800w`;
    img.sizes = '(max-width: 760px) 260px, 380px';
  }
  if (p.cutW && p.cutH) {
    img.width = p.cutW;
    img.height = p.cutH;
  }
  img.hidden = false;
  const over = () => state.won || state.tries.length >= 6;
  function draw() {
    const shown = Math.min(6, state.tries.length + 1);
    document.getElementById('g-clues')!.innerHTML = clues
      .map((c, i) => `<li class="${i < shown || over() ? 'on' : ''}">${i < shown || over() ? esc(c) : 'Locked'}</li>`)
      .join('');
    document.getElementById('g-tries')!.innerHTML = state.tries
      .map(t => `<li class="${norm(t) === norm(p.name) ? 'hit' : 'miss'}">${norm(t) === norm(p.name) ? '✓' : '✗'} ${esc(t)}</li>`)
      .join('');
    document.getElementById('g-left')!.textContent = over()
      ? state.won
        ? 'Got it!'
        : 'Unlucky'
      : `${6 - state.tries.length} guess${6 - state.tries.length === 1 ? '' : 'es'} left`;
    img.classList.toggle('reveal', over());
    form!.hidden = over();
    const done = document.getElementById('g-done')!;
    done.hidden = !over();
    if (over()) {
      const grid = state.tries.map(t => (norm(t) === norm(p.name) ? '🎯' : '⬛')).join('');
      done.innerHTML = `<p class="poster big">${esc(p.name)}</p>
        <p>${state.won ? `Nailed it in ${state.tries.length}. Streak: <b>${state.streak}</b> (best ${state.best}).` : 'Better luck tomorrow. Streak reset.'}</p>
        <div class="row"><a class="btn" href="/players/${esc(p.slug)}">Their profile →</a><button class="btn share" type="button">Share ${grid}</button></div>
        <p class="muted small">A new player at midnight, UK time.</p>`;
      done.querySelector<HTMLButtonElement>('.share')!.onclick = async () => {
        const text = `Oche News · Guess the player ${day}\n${grid} ${state.won ? `${state.tries.length}/6` : 'X/6'}`;
        try {
          if (navigator.share) await navigator.share({ text, url: location.href });
          else await navigator.clipboard.writeText(`${text}\n${location.href}`);
        } catch {
          /* cancelled */
        }
      };
    }
  }
  form.onsubmit = e => {
    e.preventDefault();
    const input = document.getElementById('g-in') as HTMLInputElement;
    const v = input.value.trim();
    if (!v || over()) return;
    state.tries.push(v);
    input.value = '';
    if (norm(v) === norm(p.name)) {
      state.won = true;
      state.streak = (state.streak || 0) + 1;
      state.best = Math.max(state.best || 0, state.streak);
    } else if (state.tries.length >= 6) state.streak = 0;
    persist();
    draw();
  };
  draw();
}
document.addEventListener('astro:page-load', init);
