import sharp from 'sharp';

const tolerance = 24;
const featherLimit = 110;

const rgba = input => sharp(input).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });

function perimeter(width, height) {
  const pixels = [];
  for (let x = 0; x < width; x++) {
    pixels.push(x);
    if (height > 1) pixels.push((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    pixels.push(y * width);
    if (width > 1) pixels.push(y * width + width - 1);
  }
  return pixels;
}

const opaquePixels = (data, border) => border.filter(pixel => data[pixel * 4 + 3] > 200);

export async function hasOpaqueBorder(input) {
  const { data, info } = await rgba(input);
  const border = perimeter(info.width, info.height);
  return opaquePixels(data, border).length > border.length / 2;
}

/** Return the original input, a repaired PNG, or null if the background cannot be removed. */
export async function cleanCutout(input) {
  const { data, info } = await rgba(input);
  const { width, height } = info;
  const border = perimeter(width, height);
  const opaque = opaquePixels(data, border);
  if (opaque.length <= border.length / 2) return input;

  // The subject can meet the edge, so estimate the background with the median.
  const colour = [0, 1, 2].map(channel => {
    const values = opaque.map(pixel => data[pixel * 4 + channel]).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  const distance = pixel =>
    Math.max(Math.abs(data[pixel * 4] - colour[0]), Math.abs(data[pixel * 4 + 1] - colour[1]), Math.abs(data[pixel * 4 + 2] - colour[2]));
  if (Math.min(...colour) < 200 || opaque.filter(pixel => distance(pixel) <= tolerance).length < opaque.length * 0.75) return null;

  const queue = new Uint32Array(width * height);
  const visited = new Uint8Array(width * height);
  let length = 0;
  const add = pixel => {
    if (visited[pixel] || distance(pixel) > tolerance) return;
    visited[pixel] = 1;
    queue[length++] = pixel;
    data.fill(0, pixel * 4, pixel * 4 + 4);
  };
  const neighbours = (pixel, visit) => {
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < width * (height - 1)) visit(pixel + width);
  };
  for (const pixel of border) add(pixel);
  for (let i = 0; i < length; i++) neighbours(queue[i], add);
  if (length === queue.length || opaquePixels(data, border).length > border.length / 2) return null;

  // Feather one pixel into the subject and remove the light matte from its RGB.
  const feather = pixel => {
    if (visited[pixel]) return;
    const delta = distance(pixel);
    if (delta >= featherLimit) return;
    visited[pixel] = 1;
    const coverage = (delta - tolerance) / (featherLimit - tolerance);
    const offset = pixel * 4;
    for (let channel = 0; channel < 3; channel++) {
      const value = colour[channel] + (data[offset + channel] - colour[channel]) / coverage;
      data[offset + channel] = Math.round(Math.max(0, Math.min(255, value)));
    }
    data[offset + 3] = Math.round(data[offset + 3] * coverage);
  };
  for (let i = 0; i < length; i++) neighbours(queue[i], feather);

  const image = await sharp(data, { raw: { width, height, channels: 4 } })
    .trim({ background: '#00000000', threshold: 1, lineArt: true })
    .png()
    .toBuffer();
  return (await hasOpaqueBorder(image)) ? null : image;
}
