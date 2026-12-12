// Orders of play and draws the PDC announces before its match feed carries them.
//
// The PDC's feed often lists a whole round on one placeholder day and time (all 32 of the
// World Championship's round two on 20 December, 12:30) long after pdc.tv has published the
// real order of play. The newsdesk (NEWSDESK.md, section 10) fills that gap:
//
//   node scripts/news/announced.mjs --status   rounds of the current event still on a placeholder,
//                                              with each match's fixture id and known players
//   node scripts/news/announced.mjs --check    validates src/data/schedules.json and
//                                              src/data/draws/*.json (exit 1 on any problem)
//
// src/data/schedules.json: { "<event id>": [ { round, name, source, published,
//   placeholder: [date, "HH:MM"], fixtures: { "<fixture id>": [date, "HH:MM", order] } } ] }
// The announced times are used only while the feed still shows the placeholder (withSchedule in
// src/lib/pdc/feed.mjs); as soon as the PDC's own data has times, those win.
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const readJson = f => JSON.parse(readFileSync(ROOT + f, 'utf8'));

/** A round the feed still shows on one placeholder slot: at least 6 matches on the same day and time. */
export function placeholderRounds(tournament) {
  const out = [];
  for (const s of tournament?.stages || []) {
    const by = new Map();
    for (const f of s.fixtures || []) {
      if (!f.date || !f.time) continue;
      const k = `${f.date} ${f.time}`;
      by.set(k, [...(by.get(k) || []), f]);
    }
    for (const [k, fx] of by) if (fx.length >= 6) out.push({ round: s.name, placeholder: k.split(' '), fixtures: fx });
  }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Problems with the announced schedules and draws, as readable lines (empty when all is well).
 * @param {{ schedules: any, draws: Record<string, any>, tournament: any }} o
 */
export function checkAnnounced({ schedules, draws, tournament }) {
  const errs = [];
  const cur = tournament ? String(tournament.id) : null;
  const known = new Set((tournament?.stages || []).flatMap(s => (s.fixtures || []).map(f => String(f.id))));
  if (!schedules || typeof schedules !== 'object' || Array.isArray(schedules)) return ['schedules.json: must be an object keyed by event id'];
  for (const [tid, rounds] of Object.entries(schedules)) {
    if (!/^\d+$/.test(tid)) errs.push(`schedules.json: "${tid}" is not an event id`);
    if (!Array.isArray(rounds)) {
      errs.push(`schedules.json ${tid}: must be a list of rounds`);
      continue;
    }
    const seen = new Map();
    const slots = new Set();
    rounds.forEach((r, i) => {
      const at = `schedules.json ${tid}[${i}]`;
      if (!r.round || !r.source || !DATE.test(r.published || '')) errs.push(`${at}: needs round, source and published (YYYY-MM-DD)`);
      if (!/^https:\/\/(www\.)?pdc\.tv\//.test(r.source || '')) errs.push(`${at}: source must be a pdc.tv page`);
      if (!Array.isArray(r.placeholder) || !DATE.test(r.placeholder[0]) || !TIME.test(r.placeholder[1]))
        errs.push(`${at}: placeholder must be [YYYY-MM-DD, HH:MM]`);
      const fx = Object.entries(r.fixtures || {});
      if (!fx.length) errs.push(`${at}: no fixtures`);
      for (const [id, v] of fx) {
        if (seen.has(id)) errs.push(`${at}: fixture ${id} is also in round ${seen.get(id)}`);
        seen.set(id, i);
        if (!Array.isArray(v) || v.length !== 3 || !DATE.test(v[0]) || !TIME.test(v[1]) || !Number.isInteger(v[2]) || v[2] < 1) {
          errs.push(`${at}: fixture ${id} must be [YYYY-MM-DD, HH:MM, order from 1]`);
          continue;
        }
        const slot = v.join(' ');
        if (slots.has(slot)) errs.push(`${at}: two matches share ${slot}`);
        slots.add(slot);
        if (tid === cur) {
          if (!known.has(id)) errs.push(`${at}: fixture ${id} is not in this event's feed`);
          if (v[0] < tournament.start || v[0] > tournament.end)
            errs.push(`${at}: fixture ${id} on ${v[0]} is outside the event (${tournament.start} to ${tournament.end})`);
        }
      }
    });
  }
  for (const [tid, d] of Object.entries(draws || {})) {
    const at = `draws/${tid}.json`;
    if (!d?.stage || !d?.note || !Array.isArray(d?.matches) || !d.matches.length) {
      errs.push(`${at}: needs note, stage and matches`);
      continue;
    }
    const names = new Set();
    d.matches.forEach((m, i) => {
      const ok =
        Array.isArray(m) &&
        m.length === 4 &&
        [m[1], m[3]].every(n => typeof n === 'string' && n.trim()) &&
        [m[0], m[2]].every(s => s === null || (Number.isInteger(s) && s > 0));
      if (!ok) errs.push(`${at}: match ${i + 1} must be [seed or null, name, seed or null, name]`);
      else
        for (const n of [m[1], m[3]]) {
          if (names.has(n) && !/^(qualifier|tbc|tbd)/i.test(n)) errs.push(`${at}: ${n} is drawn twice`);
          names.add(n);
        }
    });
  }
  return errs;
}

/** The repository's real files, for --check and the test that guards them. */
export function loadAnnounced() {
  const draws = {};
  const dir = ROOT + 'src/data/draws/';
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (/^\d+\.json$/.test(f)) draws[f.replace('.json', '')] = readJson(`src/data/draws/${f}`);
  return { schedules: readJson('src/data/schedules.json'), draws, tournament: readJson('src/data/tournament.json').tournament };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = loadAnnounced();
  if (process.argv.includes('--check')) {
    const errs = checkAnnounced(data);
    for (const e of errs) console.error(e);
    console.log(errs.length ? `${errs.length} problem(s)` : 'announced schedules and draws: OK');
    process.exit(errs.length ? 1 : 0);
  }
  const t = data.tournament;
  const done = new Set((data.schedules[String(t.id)] || []).flatMap(r => Object.keys(r.fixtures || {})));
  const rounds = placeholderRounds(t);
  console.log(`${t.name} (event ${t.id}, ${t.start} to ${t.end})`);
  if (!rounds.length) console.log('No round is on a placeholder: the feed has real times. Nothing to add.');
  for (const r of rounds) {
    const todo = r.fixtures.filter(f => !done.has(String(f.id)));
    console.log(`\n${r.round}: ${r.fixtures.length} matches on the placeholder ${r.placeholder.join(' ')} (${todo.length} without an announced slot)`);
    for (const f of todo) console.log(`  ${f.id}  ${f.p1?.name || '(to be decided)'} v ${f.p2?.name || '(to be decided)'}`);
  }
}
