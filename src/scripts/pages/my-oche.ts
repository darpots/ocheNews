// Browser script for /my (moved out of the page so it can be checked and tested on its own).
import { followed, toggleFollow } from '../../lib/follow.mjs';
import { API, normaliseTournament } from '../../lib/pdc.mjs';
import { esc } from '../../lib/html.mjs';
const sn = (n: string) => n.split(' ').slice(1).join(' ') || n;
async function init() {
  const root = document.getElementById('my');
  if (!root) return;
  const { t, players, news } = JSON.parse(document.getElementById('my-data')!.textContent!);
  const draw = async () => {
    const mine = followed();
    if (!mine.length) {
      // Nobody followed yet: one tap on a top player to start.
      root.innerHTML = `<div class="empty"><h3>Follow a few players to start</h3><p>Tap to follow, or find anyone with search.</p></div>
        <div class="sugg">${players
          .slice(0, 16)
          .map((p: any) => `<button type="button" class="chip" data-add="${esc(p.id)}" data-name="${esc(p.name)}">☆ ${esc(p.name)}</button>`)
          .join('')}</div>`;
      return;
    }
    const ids = new Set(mine.map((p: any) => p.id));
    let tour: any = null;
    try {
      tour = normaliseTournament(await (await fetch(`${API.tournaments}${t.id}`)).json());
    } catch {
      /* offline */
    }
    const fx = tour
      ? tour.stages
          .flatMap((s: any) => s.fixtures.map((f: any) => ({ ...f, stage: s.name })))
          .filter((f: any) => (f.p1 && ids.has(f.p1.id)) || (f.p2 && ids.has(f.p2.id)))
      : [];
    const profiles = await Promise.all(
      mine.map((p: any) =>
        fetch(`/data/players/${p.id}.json`)
          .then(r => (r.ok ? r.json() : null))
          .catch(() => null),
      ),
    );
    const card = (p: any, prof: any) => {
      const meta = players.find((x: any) => x.id === p.id);
      const form = (prof?.form || [])
        .slice(0, 5)
        .map((m: any) => `<i class="${m.won ? 'w' : 'l'}" title="${esc(`v ${m.opp || ''} ${m.my}–${m.their}`)}">${m.won ? 'W' : 'L'}</i>`)
        .join('');
      const theirs = news.filter((n: any) => n.players.includes(p.name)).slice(0, 3);
      const games = fx
        .filter((f: any) => f.p1?.id === p.id || f.p2?.id === p.id)
        .sort((a: any, b: any) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))
        .slice(0, 3);
      return `<article class="pc tile tile-card">
        <header>${meta?.avatar ? `<img src="${esc(meta.avatar)}" alt="" width="52" height="52">` : ''}<div><a class="nm" href="/players/${esc(meta?.slug || '')}">${esc(p.name)}</a><span class="muted">${meta ? `World #${meta.pos} · ${meta.avg ? meta.avg.toFixed(2) + ' avg' : ''}` : ''}</span></div>
          <button type="button" class="unf" data-drop="${esc(p.id)}" data-name="${esc(p.name)}" aria-label="Unfollow ${esc(p.name)}">★</button></header>
        ${form ? `<div class="form"><span class="lbl">Form</span>${form}</div>` : ''}
        ${
          games.length
            ? `<ul class="gm">${games
                .map((f: any) => {
                  const opp = f.p1?.id === p.id ? f.p2 : f.p1;
                  const sc =
                    f.status === 'upcoming'
                      ? `${f.date ? new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) : ''} ${f.time || ''}`
                      : f.p1?.id === p.id
                        ? `${f.s1}–${f.s2}`
                        : `${f.s2}–${f.s1}`;
                  const res = f.status === 'result' ? (f.winner === p.id ? 'w' : 'l') : f.status;
                  return `<li><a href="/match?id=${esc(f.id)}"><span>${esc(f.stage)} v ${esc(opp ? sn(opp.name) : 'TBC')}</span><b class="${res}">${esc(sc)}</b></a></li>`;
                })
                .join('')}</ul>`
            : `<p class="muted small">Not in the ${esc(t.name)}.</p>`
        }
        ${theirs.length ? `<ul class="nw">${theirs.map((n: any) => `<li><a href="/news/${esc(n.slug)}">${esc(n.headline)}</a></li>`).join('')}</ul>` : ''}
      </article>`;
    };
    root.innerHTML = `<div class="cards">${mine.map((p: any, i: number) => card(p, profiles[i])).join('')}</div>`;
  };
  root.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-add],[data-drop]');
    if (!b) return;
    toggleFollow(b.dataset.add || b.dataset.drop, b.dataset.name);
    draw();
  };
  draw();
}
document.addEventListener('astro:page-load', init);
