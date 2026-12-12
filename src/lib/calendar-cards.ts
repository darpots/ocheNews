// The calendar page's event cards: this season and the two years before.

import { raceFor } from './races';
import calendar from '../data/calendar.json';
import { avatarSrc, cutout } from '../lib/images.mjs';
import { getCollection } from 'astro:content';
import current from '../data/tournament.json';
import venuePhotos from '../data/venue-photos.json';
import { countryName, isMajor } from '../lib/pdc.mjs';
import { avatarColours } from '../lib/format.mjs';
import { ukDate } from './html.mjs';

export const pic = (name: string) => avatarSrc(name);
export const av = (name: string) => {
  const [c1, c2] = avatarColours(name);
  return `--c1:${c1};--c2:${c2}`;
};
export const days = (e: { start: string; end: string }) => Math.round((Date.parse(e.end) - Date.parse(e.start)) / 864e5) + 1;

export type Ev = (typeof calendar.events)[number];
export const events = calendar.events as Ev[];
export const months = new Map<string, Ev[]>();
for (const e of events) {
  const k = e.start.slice(0, 7);
  if (!months.has(k)) months.set(k, []);
  months.get(k)!.push(e);
}
export const place = (e: { venue: string | null; city: string | null }) =>
  e.venue && e.city && e.venue.includes(e.city) ? e.venue : [e.venue, e.city].filter(Boolean).join(' · ');

const normPlace = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const CITY_COUNTRY: Record<string, string> = {
  aberdeen: 'Scotland',
  amsterdam: 'Netherlands',
  antwerp: 'Belgium',
  auckland: 'New Zealand',
  barnsley: 'England',
  basel: 'Switzerland',
  belfast: 'Northern Ireland',
  berlin: 'Germany',
  birmingham: 'England',
  blackpool: 'England',
  bratislava: 'Slovakia',
  brighton: 'England',
  brisbane: 'Australia',
  budapest: 'Hungary',
  cardiff: 'Wales',
  copenhagen: 'Denmark',
  coventry: 'England',
  'den bosch': 'Netherlands',
  dortmund: 'Germany',
  dubai: 'United Arab Emirates',
  dublin: 'Ireland',
  edinburgh: 'Scotland',
  exeter: 'England',
  frankfurt: 'Germany',
  ghent: 'Belgium',
  glasgow: 'Scotland',
  gliwice: 'Poland',
  goettingen: 'Germany',
  gothenburg: 'Sweden',
  gottingen: 'Germany',
  graz: 'Austria',
  hamilton: 'New Zealand',
  hildesheim: 'Germany',
  jena: 'Germany',
  kiel: 'Germany',
  krakow: 'Poland',
  leeds: 'England',
  leeuwarden: 'Netherlands',
  leicester: 'England',
  leverkusen: 'Germany',
  lieven: 'France',
  lievin: 'France',
  liverpool: 'England',
  london: 'England',
  maastricht: 'Netherlands',
  manama: 'Bahrain',
  manchester: 'England',
  melbourne: 'Australia',
  'milton keynes': 'England',
  minehead: 'England',
  munich: 'Germany',
  'new york': 'USA',
  newcastle: 'England',
  nottingham: 'England',
  paris: 'France',
  prague: 'Czechia',
  premstatten: 'Austria',
  riesa: 'Germany',
  riyadh: 'Saudi Arabia',
  rosmalen: 'Netherlands',
  rotterdam: 'Netherlands',
  saarbrucken: 'Germany',
  salzburg: 'Austria',
  sheffield: 'England',
  sindelfingen: 'Germany',
  sydney: 'Australia',
  trier: 'Germany',
  vienna: 'Austria',
  warsaw: 'Poland',
  wieze: 'Belgium',
  wigan: 'England',
  wollongong: 'Australia',
  wolverhampton: 'England',
  zwolle: 'Netherlands',
};

const NAME_COUNTRY: [RegExp, string][] = [
  [/\bdutch\b/i, 'Netherlands'],
  [/\bgerman\b/i, 'Germany'],
  [/\baustrian\b/i, 'Austria'],
  [/\bbelgian\b|\bflanders\b/i, 'Belgium'],
  [/\bswiss\b/i, 'Switzerland'],
  [/\bczech\b/i, 'Czechia'],
  [/\bhungarian\b/i, 'Hungary'],
  [/\bpoland\b|\bpolish\b/i, 'Poland'],
  [/\bslovak/i, 'Slovakia'],
  [/\baustralian\b/i, 'Australia'],
  [/\bnew zealand\b/i, 'New Zealand'],
  [/\bbahrain\b/i, 'Bahrain'],
  [/\bsaudi\b/i, 'Saudi Arabia'],
  [/\bdubai\b/i, 'United Arab Emirates'],
  [/\bnordic\b/i, 'Denmark'],
  [/\bus darts\b/i, 'USA'],
];

export function eventCountry(e: { country?: string | null; city?: string | null; venue?: string | null; name?: string | null }): string | null {
  if (e.country) {
    const raw = e.country.trim();
    if (/^[a-z]{2}(?:-[a-z]{3})?$/i.test(raw)) return countryName(raw.toUpperCase()) || raw;
    return raw;
  }
  if (e.city) {
    const full = normPlace(e.city);
    if (CITY_COUNTRY[full]) return CITY_COUNTRY[full];
    const head = normPlace(e.city.split(',')[0]);
    if (CITY_COUNTRY[head]) return CITY_COUNTRY[head];
  }
  if (e.venue) {
    const v = normPlace(e.venue);
    for (const [city, country] of Object.entries(CITY_COUNTRY)) {
      if (v.includes(city)) return country;
    }
  }
  if (e.name) {
    for (const [re, country] of NAME_COUNTRY) {
      if (re.test(e.name)) return country;
    }
  }
  return null;
}

export function eventLocation(e: { venue: string | null; city: string | null; country?: string | null; name?: string | null }): string | null {
  let base = e.venue?.trim() || '';
  const cityHead = e.city ? e.city.split(',')[0].trim() : '';
  if (!base && cityHead) {
    base = cityHead;
  } else if (base && cityHead) {
    const nb = normPlace(base);
    const nc = normPlace(cityHead);
    if (!nb.includes(nc) && !(nc === 'lieven' && nb.includes('lievin'))) {
      base = `${base}, ${cityHead}`;
    }
  }
  const country = eventCountry(e);
  if (country) {
    if (!base) return country;
    if (!normPlace(base).includes(normPlace(country))) return `${base}, ${country}`;
  }
  return base || null;
}
export const kind = (e: Ev) => e.broadcaster;
// Completed events start hidden in the HTML too (the site rebuilds daily), so the
// "Include past 2 years" toggle is right even before the script below runs.
export const builtOn = ukDate();
export const isPast = (e: Ev) => e.end < builtOn;
export const isLive = (e: Ev) => e.start <= builtOn && e.end >= builtOn;
export function liveProgress(e: Ev) {
  const day = days({ start: e.start, end: builtOn });
  const round = e.id === current.tournament.id ? current.tournament.stages.find(stage => stage.fixtures.some(fixture => fixture.date === builtOn))?.name : '';
  return { day, round };
}

// The calendar opens on the previous, current and next tournaments: scrolled to the
// month of the latest event to have finished, with the two years before above it.
const lastDone = events
  .filter(isPast)
  .map(e => e.start.slice(0, 7))
  .sort()
  .pop();
const focusMonth = lastDone || [...months.keys()].sort()[0] || '';
export const focusMonths = [...months.entries()].filter(([k]) => k >= focusMonth);
export const pastMonths = [...months.entries()].filter(([k]) => k < focusMonth);

// What each event's page has, shown as badges so people know it's there.
const allNews = (await getCollection('news')).map(n => n.data); // top-level await: fine in an ES module
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const newsFor = (e: Ev) =>
  allNews.filter(n =>
    n.tournament
      ? n.tournament === e.id
      : n.tags.some(t => t.toLowerCase() === e.name.toLowerCase()) && n.date.slice(0, 10) >= shift(e.start, -7) && n.date.slice(0, 10) <= shift(e.end, 3),
  ).length;
const KNOCKOUT_FREE = /premier league/i; // league nights have a bracket but no "draw" as such
const hasDraw = (e: Ev) => ((e as any).fixtures > 0 || e.id === current.tournament.id) && !KNOCKOUT_FREE.test(e.name);
export function badges(e: Ev) {
  const b: { cls: string; text: string }[] = [];
  if (isLive(e)) b.push({ cls: 'live', text: 'Live scores' });
  else if (isPast(e)) b.push({ cls: 'res', text: 'Results' });
  else if ((e as any).fixtures > 0) b.push({ cls: 'sched', text: 'Schedule out' });
  if (hasDraw(e)) b.push({ cls: 'draw', text: 'Draw' });
  // Events picked from a ranking list: the qualification race (src/lib/races.ts).
  const race = raceFor(e, builtOn);
  if (race) b.push({ cls: 'race', text: race.live ? 'Qualification race on' : race.days ? `Race opens in ${race.days} days` : 'Race opens soon' });
  const n = newsFor(e);
  if (n) b.push({ cls: 'news', text: `News ${n}` });
  return b;
}
// Majors get a wide feature card with a licensed photo that fits the event.
const MAJOR_PHOTO: [RegExp, string][] = [
  [/world championship/i, 'ally-pally-crowd'],
  [/matchplay/i, 'winter-gardens'],
  [/grand slam/i, 'on-stage'],
  [/grand prix/i, 'board-lights'],
  [/uk open/i, 'crowd-180s'],
  [/european championship/i, 'darts-cluster'],
  [/players championship/i, 'referee'],
  [/masters/i, 'confetti'],
  [/world cup/i, 'crowd-signs'],
  [/world series/i, 'walk-on-crowd'],
];
// The eight PDC majors (by name: the feed's own flag also covers the Premier League and other TV events).
export const featured = (e: Ev) => isMajor(e.name);
const photoFor = (e: Ev) => MAJOR_PHOTO.find(([re]) => re.test(e.name))?.[1] || 'arena';
// Every card has a background: the venue's photo, else (for majors) a fitting
// library photo, else one of eight generated backgrounds picked by the event id.
const venueKey = (v: string | null) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const VENUES = venuePhotos as Record<string, unknown>;
export const bgFor = (e: Ev) => {
  const k = venueKey(e.venue);
  if (VENUES[k]) return `/venues/${k}-600.webp`;
  if (featured(e)) return `/news-img/${photoFor(e)}-600.webp`;
  return `/venues/bg-${(Number(e.id) % 8) + 1}-600.webp`;
};
export const champCut = (e: Ev) => (e.winner ? cutout(e.winner.name, 'pdc') : null);
