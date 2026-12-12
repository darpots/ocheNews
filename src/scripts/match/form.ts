// Earlier meetings and each player's last 12 months side by side.
import { fetchH2H, h2hSummary, renderH2H } from '../../lib/h2h.mjs';
import type { Fixture, Participant } from '../../lib/pdc-types';
import { comparisonPlayers } from './charts';
import { surname } from './names';
import { errorHtml, setBusy, skelHtml } from '../site/states';

/** Head to head from the PDC: every earlier meeting, oriented to this match's players. Loaded once per match. */
export async function headToHead(f: Fixture) {
  const box = document.getElementById('h2h'),
    out = document.getElementById('hh'),
    sub = document.getElementById('hh-sub');
  if (!box || !out || !sub || box.dataset.done === f.id) return;
  const a = f.attributes,
    ids = [String(a.participant1?.participantID || ''), String(a.participant2?.participantID || '')];
  if (!ids[0] || !ids[1]) return;
  box.dataset.done = f.id;
  box.hidden = false;
  setBusy(box, true);
  sub.textContent = '';
  out.innerHTML = skelHtml('Loading head-to-head meetings', 'h2h', 3);
  try {
    const games = await fetchH2H(ids[0], ids[1], f.id);
    setBusy(box, false);
    sub.textContent = h2hSummary(games);
    out.innerHTML = renderH2H(games, [surname(a.participant1), surname(a.participant2)]);
  } catch {
    box.dataset.done = '';
    setBusy(box, false);
    sub.textContent = '';
    out.innerHTML = errorHtml('Could not load head-to-head meetings. Check your connection and try again.', { retryAttr: 'data-match-h2h-retry' });
  }
}

type Profile = { season?: { played: number; won: number; stats?: { avg: number; f9: number; co: number; t80: number; matches: number } } } | null;

/** Form from the players' profile files (every ranked player): last 12 months side by side. */
export async function formTape(ps: Participant[]) {
  const box = document.getElementById('tape'),
    tp = document.getElementById('tp');
  if (!box || !tp) return;
  box.hidden = false;
  setBusy(box, true);
  tp.innerHTML = skelHtml('Loading recent form', 'rows', 3);
  const prof: Profile[] = await Promise.all(
    ps.map(p =>
      fetch(`/data/players/${p?.participantID}.json`)
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null),
    ),
  );
  setBusy(box, false);
  if (!prof.some(Boolean)) {
    box.hidden = true;
    return;
  }
  const st = prof.map(x => x?.season?.stats || null),
    se = prof.map(x => x?.season || null);
  const rows: [string, number | null, number | null, (v: number) => string][] = [
    ['Average', st[0]?.avg ?? null, st[1]?.avg ?? null, v => v.toFixed(2)],
    ['First 9 average', st[0]?.f9 ?? null, st[1]?.f9 ?? null, v => v.toFixed(2)],
    ['Checkout %', st[0]?.co ?? null, st[1]?.co ?? null, v => `${v.toFixed(1)}%`],
    ['180s per match', st[0] ? st[0].t80 / st[0].matches : null, st[1] ? st[1].t80 / st[1].matches : null, v => v.toFixed(1)],
    ['Matches won', se[0]?.played ? (se[0].won / se[0].played) * 100 : null, se[1]?.played ? (se[1].won / se[1].played) * 100 : null, v => `${Math.round(v)}%`],
  ];
  tp.innerHTML =
    comparisonPlayers(ps.map(surname)) +
    rows
      .filter(([, x, y]) => x != null || y != null)
      .map(([label, x, y, show]) => {
        const X = x ?? 0,
          Y = y ?? 0,
          max = Math.max(X, Y, 1);
        const better = x == null || y == null || X === Y ? 0 : X > Y ? 1 : 2;
        const bar = (v: number | null, k: number) => (v == null ? '' : `<i class="b${k}" style="width:${(v / max) * 100}%"></i>`);
        return `<div class="cr"><span class="v l${better === 1 ? ' hi' : ''}">${x == null ? '–' : show(X)}</span><div class="bars">${bar(x, 0)}</div><span class="lab">${label}</span><div class="bars r">${bar(y, 1)}</div><span class="v r${better === 2 ? ' hi' : ''}">${y == null ? '–' : show(Y)}</span></div>`;
      })
      .join('');
  box.hidden = false;
}
