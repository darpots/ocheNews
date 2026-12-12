import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { cleanCutout, hasOpaqueBorder } from '../scripts/lib/cutout-alpha.mjs';

test('cut-out background removal preserves enclosed whites and feathers the edge', async () => {
  const width = 11;
  const height = 11;
  const pixels = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const radius = Math.abs(x - 5) + Math.abs(y - 5);
      const offset = (y * width + x) * 4;
      if (radius === 4) pixels.fill(208, offset, offset + 3);
      if (radius > 0 && radius < 4) pixels.fill(48, offset, offset + 3);
    }
  }
  const source = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
  assert.equal(await hasOpaqueBorder(source), true);
  const repaired = await cleanCutout(source);
  assert.ok(Buffer.isBuffer(repaired));
  assert.equal(await hasOpaqueBorder(repaired), false);
  const { data, info } = await sharp(repaired).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 9);
  assert.equal(data[3], 0);
  assert.ok(data[4 * info.width * 4 + 3] > 0 && data[4 * info.width * 4 + 3] < 255);
  const centre = (4 * info.width + 4) * 4;
  assert.deepEqual([...data.subarray(centre, centre + 4)], [255, 255, 255, 255]);
});

test('a cut-out with a non-uniform opaque background is rejected', async () => {
  const source = await sharp(Buffer.from([255, 255, 255, 0, 30, 70, 255, 255, 255, 100, 150, 200]), {
    raw: { width: 2, height: 2, channels: 3 },
  })
    .png()
    .toBuffer();
  assert.equal(await cleanCutout(source), null);
});

test('400px cut-outs have transparent borders', async () => {
  const dir = new URL('../public/cutouts/', import.meta.url);
  const files = (await readdir(dir)).filter(file => file.endsWith('-400.webp')).sort();
  const opaque = (await Promise.all(files.map(async file => ((await hasOpaqueBorder(fileURLToPath(new URL(file, dir)))) ? file : null)))).filter(Boolean);
  assert.deepEqual(opaque, [], `Mostly opaque borders: ${opaque.join(', ')}`);
});
