// Responsive copies of cover, venue, portrait and cut-out images:
//  - public/photos, public/news-img, public/venues: <name>-600.webp and <name>-1200.webp
//  - public/portraits: <name>-112.webp (56px @ 2x for /credits)
//  - public/cutouts: <name>-200.webp from each -400.webp (thumbnails) plus src/data/cutout-sizes.json
// Runs anywhere (sharp).
import { readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
let made = 0;
for (const dir of ['public/photos', 'public/news-img', 'public/venues']) {
  for (const f of await readdir(ROOT + dir)) {
    if (!f.endsWith('.jpg')) continue;
    for (const w of [600, 1200]) {
      const out = `${ROOT}${dir}/${f.replace('.jpg', `-${w}.webp`)}`;
      if (existsSync(out)) continue;
      await sharp(`${ROOT}${dir}/${f}`).resize({ width: w, withoutEnlargement: true }).webp({ quality: 74 }).toFile(out);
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
