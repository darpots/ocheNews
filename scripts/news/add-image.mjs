// Adds a freely licensed Wikimedia Commons photo to the news picture library, so a
// story can use it as its cover (`image`) or in its `gallery`:
//   - checks the licence is Creative Commons or public domain (anything else is refused)
//   - saves public/news-img/<key>.jpg and its -600 / -1200 .webp copies
//   - records the file, credit and licence in src/data/news-library.json (shown on /credits)
// Usage: npm run news:image -- <key> "File:Name on Commons.jpg" "Alt text" ["focus, e.g. 50% 40%"]
// Find event photos with: npm run news:image -- --search "Players Championship Finals 2026"
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { get, UA } from '../lib.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const API = 'https://commons.wikimedia.org/w/api.php?format=json&origin=*&';
const args = process.argv.slice(2);

if (args[0] === '--search') {
  const q = args.slice(1).join(' ');
  const d = await get(
    `${API}action=query&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${encodeURIComponent(q + ' darts')}&prop=imageinfo&iiprop=extmetadata|size`,
  );
  for (const p of Object.values(d.query?.pages || {})) {
    const m = p.imageinfo?.[0]?.extmetadata || {};
    console.log(`${p.title}  (${p.imageinfo?.[0]?.width}px, ${m.LicenseShortName?.value || '?'}, ${m.DateTimeOriginal?.value?.replace(/<[^>]+>/g, '') || ''})`);
  }
  process.exit(0);
}

const [key, file, alt, focus = '50% 50%'] = args;
if (!key || !/^[a-z0-9-]+$/.test(key) || !file?.startsWith('File:') || !alt) {
  console.error('usage: news:image -- <key> "File:… .jpg" "Alt text" ["50% 40%"]');
  process.exit(1);
}
const libPath = `${ROOT}src/data/news-library.json`;
const library = JSON.parse(await readFile(libPath, 'utf8'));
if (library[key]) {
  console.error(`"${key}" is already in the library`);
  process.exit(1);
}

const page = Object.values(
  (await get(`${API}action=query&titles=${encodeURIComponent(file)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1600`)).query.pages,
)[0];
const info = page.imageinfo?.[0];
if (!info) {
  console.error(`${file} is not on Commons`);
  process.exit(1);
}
const m = info.extmetadata || {};
const license = m.LicenseShortName?.value || '';
if (!/^(CC|Public domain|PD)/i.test(license) || /\bNC\b|\bND\b/.test(license)) {
  console.error(`Licence "${license}" is not free to reuse: pick another photo`);
  process.exit(1);
}
const credit = `${(m.Artist?.value || 'Unknown').replace(/<[^>]+>/g, '').trim()}, Wikimedia Commons`;

const res = await fetch(info.thumburl || info.url, { headers: { 'user-agent': UA } });
if (!res.ok) {
  console.error(`download failed: ${res.status}`);
  process.exit(1);
}
const out = `${ROOT}public/news-img/${key}`;
const img = sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 1600, withoutEnlargement: true });
await img.clone().jpeg({ quality: 78, mozjpeg: true }).toFile(`${out}.jpg`);
for (const w of [600, 1200]) await sharp(`${out}.jpg`).resize({ width: w, withoutEnlargement: true }).webp({ quality: 74 }).toFile(`${out}-${w}.webp`);

library[key] = { file, alt, focus, credit, license, licenseUrl: m.LicenseUrl?.value || 'https://commons.wikimedia.org/wiki/' + encodeURIComponent(file) };
await writeFile(libPath, JSON.stringify(library, null, 1) + '\n');
console.log(`added "${key}": ${credit} (${license})`);
