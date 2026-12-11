// Browser script for /play/predictor (moved out of the page so it can be checked and tested on its own).
import { API, normaliseTournament } from '../../lib/pdc.mjs';
import { patch, setText } from '../../lib/morph.mjs';
import { esc } from '../../lib/html.mjs';
const KEY = 'oche:picks';
type Pick = { p: string; t: string };
const load = (): Record<string, Pick> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
};
const save = (x: Record<string, Pick>) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(x));
  } catch {
    /* private mode */
  }
};
const surname = (n: string) => n.split(' ').slice(1).join(' ') || n;
const ldn = () => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map(x => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
};
const ranks = new Map<string, number>();

function init() {
  const board = document.getElementById('pboard');
  if (!board) return;
  let t = JSON.parse(document.getElementById('p-data')!.textContent!);
  const avatars: Record<string, { img: string | null; init: string; bg: string }> = t.avatars || {};
  const avHtml = (name: string) => {
    const a = avatars[name];
    if (a?.img) return `<span class="pk-av"><img src="${esc(a.img)}" alt="" width="34" height="34" loading="lazy" decoding="async"></span>`;
    const init =
      a?.init ||
      name
        .split(/\s+/)
        .map(w => w[0] || '')
        .join('')
        .slice(0, 2)
        .toUpperCase();
    const bg = a?.bg ? ` style="background:${esc(a.bg)}"` : '';
    return `<span class="pk-av"${bg}>${esc(init)}</span>`;
  };
  // World rankings for the underdog bonus (the search index has them).
  fetch('/search.json')
    .then(r => r.json())
    .then((idx: any[]) => {
      for (const x of idx)
        if (x.t === 'p') {
          const m = String(x.s).match(/World #(\d+)/);
          if (m) ranks.set(x.n, Number(m[1]));
        }
      draw();
    })
    .catch(() => {});

  const locked = (f: any) => f.status !== 'upcoming' || (f.date && `${f.date} ${f.time || '00:00'}` <= ldn());
  const underdog = (f: any, id: string) => {
    const r1 = ranks.get(f.p1.name) ?? 999,
      r2 = ranks.get(f.p2.name) ?? 999;
    return id === f.p1.id ? r1 > r2 : r2 > r1;
  };
  function score() {
    const picks = load();
    let pts = 0,
      hit = 0,
      settled = 0,
      streak = 0;
    const all = t.stages
      .flatMap((s: any) => s.fixtures)
      .filter((f: any) => f.status === 'result' && picks[f.id])
      .sort((a: any, b: any) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
    for (const f of all) {
      settled++;
      if (picks[f.id].p === f.winner) {
        hit++;
        streak++;
        pts += underdog(f, f.winner) ? 2 : 1;
      } else streak = 0;
    }
    setText(document.getElementById('ps-pts'), String(pts));
    setText(document.getElementById('ps-hit'), `${hit}/${settled}`);
    setText(document.getElementById('ps-streak'), String(streak));
    return { pts, hit, settled };
  }
  function draw() {
    const picks = load();
    const groups: string[] = [];
    // Upcoming first (soonest first), then results (newest first).
    const fx = t.stages.flatMap((s: any) => s.fixtures.map((f: any) => ({ ...f, stage: s.name }))).filter((f: any) => f.p1 && f.p2);
    const open = fx.filter((f: any) => !locked(f)).sort((a: any, b: any) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
    const shut = fx
      .filter((f: any) => locked(f))
      .sort((a: any, b: any) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))
      .slice(0, 24);
    const row = (f: any) => {
      const pk = picks[f.id]?.p,
        isLocked = locked(f),
        done = f.status === 'result';
      const side = (p: any, s: number | null) => {
        const mine = pk === p.id,
          won = done && f.winner === p.id;
        const cls = ['pk', mine ? 'mine' : '', done ? (won ? 'won' : 'lost') : '', done && mine ? (won ? 'right' : 'wrong') : ''].join(' ');
        return `<button type="button" class="${cls}" data-f="${esc(f.id)}" data-p="${esc(p.id)}" ${isLocked ? 'disabled' : ''} aria-pressed="${mine}">
          <span class="pk-who">${avHtml(p.name)}<span class="nm">${esc(surname(p.name))}${ranks.get(p.name) ? `<small>#${ranks.get(p.name)}</small>` : ''}</span></span>${done ? `<b class="poster-num">${s ?? ''}</b>` : ''}</button>`;
      };
      const when = f.date
        ? `${new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}${f.time ? ` · ${f.time}` : ''}`
        : '';
      const note = done
        ? pk
          ? pk === f.winner
            ? `<span class="ok">✓ ${underdog(f, f.winner) ? '+2 underdog' : '+1'}</span>`
            : '<span class="no">✗</span>'
          : '<span class="muted">No pick</span>'
        : isLocked
          ? '<span class="live-dot">Locked</span>'
          : pk
            ? '<span class="muted">Picked</span>'
            : '<span class="muted">Your call</span>';
      return `<div class="m"><div class="meta"><span>${esc(f.stage)}</span><span>${esc(when)}</span>${note}</div><div class="pair">${side(f.p1, f.s1)}<i>v</i>${side(f.p2, f.s2)}</div></div>`;
    };
    if (open.length) groups.push(`<h2 class="gh">Up next</h2>${open.map(row).join('')}`);
    if (shut.length) groups.push(`<h2 class="gh">Played and locked</h2>${shut.map(row).join('')}`);
    // Patched: the minute-by-minute refresh only touches matches whose state changed.
    patch(
      board,
      groups.join('') || `<div class="empty"><h3>Nothing to call yet</h3><p>Picks open as soon as the draw for the ${esc(t.name)} is out.</p></div>`,
    );
    score();
  }
  board.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-f]');
    if (!b || b.disabled) return;
    const picks = load();
    picks[b.dataset.f!] = { p: b.dataset.p!, t: t.id };
    save(picks);
    draw();
  };
  document.getElementById('ps-share')!.onclick = async () => {
    const s = score();
    const text = `I've called ${s.hit} of ${s.settled} at the ${t.name} on Oche News (${s.pts} pts). Can you beat it?`;
    const url = `${location.origin}/play/predictor`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        (document.getElementById('ps-share') as HTMLButtonElement).textContent = 'Copied!';
      }
    } catch {
      /* cancelled */
    }
  };
  draw();
  // Fresh schedule and results from the PDC feed.
  const refresh = () =>
    fetch(`${API.tournaments}${t.id}`, { cache: 'no-store' })
      .then(r => r.json())
      .then(j => {
        t = normaliseTournament(j);
        draw();
      })
      .catch(() => {});
  refresh();
  clearInterval((window as any).__predTimer);
  (window as any).__predTimer = setInterval(() => {
    if (!document.hidden && document.getElementById('pboard')) refresh();
  }, 60_000);
}
document.addEventListener('astro:page-load', init);
