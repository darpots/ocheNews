// Share images (1200×630 JPEG, plus 4:3 and square copies of story pictures for
// Google) built with sharp at build time. Pictures only, no text, so they look the
// same wherever the site is built.
import sharp, { type Sharp } from 'sharp';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PUB = join(process.cwd(), 'public');
const W = 1200,
  H = 630;
/** Picture shapes: the share card, and the 4:3 and square shapes Google asks for on news stories. */
export const SHAPES = { wide: [W, H], '4x3': [1200, 900], square: [1200, 1200] } as const;
export type Shape = keyof typeof SHAPES;
const TONES: Record<string, [string, string]> = {
  ink: ['#3b3f4d', '#0b0c10'],
  red: ['#b8261f', '#2a0b0a'],
  green: ['#0e8a5f', '#08221a'],
  sky: ['#2b4bff', '#0f1640'],
};
const mark = readFileSync(join(PUB, 'favicon.svg'));

function panel(tone: string, W: number, H: number) {
  const [hi, lo] = TONES[tone] || TONES.ink;
  const ring = 'rgba(255,255,255,.08)';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><radialGradient id="g" cx="50%" cy="110%" r="90%"><stop offset="0" stop-color="${hi}"/><stop offset=".75" stop-color="${lo}"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    <g fill="none" stroke="${ring}" stroke-width="2">${[560, 420, 280, 140, 40].map(r => `<circle cx="${W / 2}" cy="${H / 2}" r="${r}"/>`).join('')}</g></svg>`);
}

async function withMark(base: Sharp, W: number) {
  const m = await sharp(mark).resize(96, 96).png().toBuffer();
  // Flatten first: sharp keeps only the last composite() call.
  const flat = await base.png().toBuffer();
  return sharp(flat)
    .composite([{ input: m, left: W - 96 - 36, top: 36 }])
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

/** A photo cropped to the shape (1200×630 by default) around its focus point ("48% 20%"). */
export async function ogPhoto(file: string, focus = '50% 30%', shape: Shape = 'wide') {
  const [W, H] = SHAPES[shape];
  const img = sharp(join(PUB, file));
  const meta = await img.metadata();
  const [fx, fy] = focus.split(' ').map(v => parseFloat(v) / 100);
  const scale = Math.max(W / meta.width!, H / meta.height!);
  const w = Math.round(meta.width! * scale),
    h = Math.round(meta.height! * scale);
  const left = Math.round(Math.min(w - W, Math.max(0, fx * w - W / 2)));
  const top = Math.round(Math.min(h - H, Math.max(0, fy * h - H / 2)));
  return withMark(sharp(await img.resize(w, h).extract({ left, top, width: W, height: H }).toBuffer()), W);
}

/** One or more players, head and shoulders, on a dark panel tinted by the tone. */
export async function ogCutouts(files: string[], tone = 'ink', shape: Shape = 'wide') {
  const [W, H] = SHAPES[shape];
  // Crop each cut-out to its top (head and shoulders), then share the width out.
  const maxW = Math.floor((W - 80) / files.length) + (files.length > 1 ? 60 : 0);
  const layers = await Promise.all(
    files.map(async f => {
      const img = sharp(join(PUB, f));
      const m = await img.metadata();
      const top = await img
        .extract({ left: 0, top: 0, width: m.width!, height: Math.min(m.height!, Math.round(m.width! * 1.05)) })
        .png()
        .toBuffer();
      return sharp(top)
        .resize({ height: Math.round(H * (files.length > 2 ? 0.89 : 0.95)), width: Math.min(maxW, Math.round(760 * (H / 630))), fit: 'inside' })
        .png()
        .toBuffer({ resolveWithObject: true });
    }),
  );
  const total = layers.reduce((s, l) => s + l.info.width, 0);
  const overlap = files.length > 1 ? Math.max(0, Math.ceil((total - (W - 40)) / (files.length - 1))) : 0;
  let x = Math.max(0, Math.round((W - (total - overlap * (files.length - 1))) / 2));
  const comp = layers.map(l => {
    const c = { input: l.data, left: Math.min(x, W - l.info.width), top: H - l.info.height };
    x += l.info.width - overlap;
    return c;
  });
  return withMark(sharp(panel(tone, W, H)).composite(comp), W);
}

export const jpeg = (buf: Buffer) => new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/jpeg' } });
