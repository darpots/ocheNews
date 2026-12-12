// Responsive copies of cover, venue, portrait and cut-out images:
//  - public/photos, public/news-img: <name>-600.webp and <name>-1200.webp
//  - public/venues: also <name>-800.webp, a lighter encode (they're only ever shown darkened, behind
//    text), and AVIF copies of the 600 and 800 sizes
//  - public/portraits: <name>-112.webp (56px @ 2x for /credits)
//  - public/cutouts: <name>-200.webp from each -400.webp (thumbnails) plus src/data/cutout-sizes.json
// Runs anywhere (sharp).
import { readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
let made = 0;
// Venue photos sit under a dark wash behind text, so a lighter encode doesn't show.
export const VENUE_Q = 62;
for (const dir of ['public/photos', 'public/news-img', 'public/venues']) {
  for (const f of await readdir(ROOT + dir)) {
    if (!f.endsWith('.jpg')) continue;
    const venue = dir === 'public/venues';
    for (const w of venue ? [600, 800, 1200] : [600, 1200]) {
      const out = `${ROOT}${dir}/${f.replace('.jpg', `-${w}.webp`)}`;
      if (existsSync(out)) continue;
      // Venue "600" is 700px wide, as find-venue-photos.mjs makes it.
      const width = venue && w === 600 ? 700 : w;
      await sharp(`${ROOT}${dir}/${f}`)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: venue ? VENUE_Q : 74 })
        .toFile(out);
      made++;
    }
    // Phone sizes of venues also as AVIF (about 40% lighter), served first through <picture>.
    if (venue)
      for (const [w, width] of [
        [600, 700],
        [800, 800],
      ]) {
        const out = `${ROOT}${dir}/${f.replace('.jpg', `-${w}.avif`)}`;
        if (existsSync(out)) continue;
        await sharp(`${ROOT}${dir}/${f}`).resize({ width, withoutEnlargement: true }).avif({ quality: 50, effort: 4 }).toFile(out);
        made++;
      }
  }
}
// Small WebP thumbnails for /credits so raw portrait JPG/PNG originals don't need deploying.
for (const f of await readdir(ROOT + 'public/portraits')) {
  if (!/\.(jpe?g|png)$/i.test(f)) continue;
  const out = `${ROOT}public/portraits/${f.replace(/\.(jpe?g|png)$/i, '-112.webp')}`;
  if (existsSync(out)) continue;
  await sharp(`${ROOT}public/portraits/${f}`).resize({ width: 112, withoutEnlargement: true }).webp({ quality: 76 }).toFile(out);
  made++;
}
// 56px avatars for small 26–32px table and predictor slots (2x on standard phones).
for (const f of await readdir(ROOT + 'public/avatars')) {
  if (!f.endsWith('.webp') || f.endsWith('-56.webp')) continue;
  const out = `${ROOT}public/avatars/${f.replace(/\.webp$/, '-56.webp')}`;
  if (existsSync(out)) continue;
  await sharp(`${ROOT}public/avatars/${f}`).resize({ width: 56, height: 56, fit: 'cover', position: 'top' }).webp({ quality: 76 }).toFile(out);
  made++;
}
// 200w cut-out tier for small thumbnails, and intrinsic dimensions of every 400w cut-out.
const cutoutSizes = {};
const cutoutFiles = (await readdir(ROOT + 'public/cutouts')).filter(f => f.endsWith('-400.webp')).sort();
for (const f of cutoutFiles) {
  const src = `${ROOT}public/cutouts/${f}`;
  const out = `${ROOT}public/cutouts/${f.replace('-400.webp', '-200.webp')}`;
  if (!existsSync(out)) {
    await sharp(src).resize({ width: 200, withoutEnlargement: true }).webp({ quality: 76 }).toFile(out);
    made++;
  }
  const meta = await sharp(src).metadata();
  if (meta.width && meta.height) cutoutSizes[f.replace('-400.webp', '')] = [meta.width, meta.height];
}
await writeFile(`${ROOT}src/data/cutout-sizes.json`, JSON.stringify(cutoutSizes) + '\n');
// Widths of the player photos, so covers can skip ones too small to look sharp.
const sizes = {};
for (const f of await readdir(ROOT + 'public/photos')) {
  if (!f.endsWith('.jpg')) continue;
  sizes[f.replace('.jpg', '')] = (await sharp(`${ROOT}public/photos/${f}`).metadata()).width;
}
await writeFile(`${ROOT}src/data/photo-sizes.json`, JSON.stringify(sizes, null, 1) + '\n');
console.log(`image sizes: ${made} written; ${Object.keys(sizes).length} photo widths, ${Object.keys(cutoutSizes).length} cut-out sizes recorded`);
