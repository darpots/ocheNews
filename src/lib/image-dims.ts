// Build-time intrinsic dimension reader for images in public/.
// Reads only the header bytes (cached per path) so Astro pages can emit exact
// width/height attributes without loading Sharp synchronously during rendering.
import { openSync, readSync, closeSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface ImageDims {
  width: number;
  height: number;
}

const cache = new Map<string, ImageDims>();
const PUBLIC = join(process.cwd(), 'public');

function readWebpDims(buf: Buffer): ImageDims | null {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const width = 1 + buf[24] + (buf[25] << 8) + (buf[26] << 16);
    const height = 1 + buf[27] + (buf[28] << 8) + (buf[29] << 16);
    return { width, height };
  }
  if (chunk === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L' && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function readPngDims(buf: Buffer): ImageDims | null {
  if (buf.length < 24 || buf[0] !== 0x89 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Intrinsic { width, height } for a site-relative image path (e.g. "/venues/foo-1200.webp"). */
export function imageDims(src: string, fallback: ImageDims = { width: 1200, height: 800 }): ImageDims {
  const cached = cache.get(src);
  if (cached) return cached;
  const file = join(PUBLIC, src.replace(/^\/+/, ''));
  let dims: ImageDims | null = null;
  if (existsSync(file)) {
    const fd = openSync(file, 'r');
    try {
      const buf = Buffer.alloc(32);
      const n = readSync(fd, buf, 0, 32, 0);
      const slice = buf.subarray(0, n);
      dims = readWebpDims(slice) || readPngDims(slice);
    } finally {
      closeSync(fd);
    }
  }
  const result = dims || fallback;
  cache.set(src, result);
  return result;
}

/**
 * The AVIF twin of a WebP srcset (or single src), keeping only the entries that have an .avif
 * copy in public/; null when none do. Venue photos have AVIF copies at 600 and 800, about 40%
 * lighter than the WebP: what a phone loads for a banner or calendar card.
 */
export function avifSrcset(srcset: string | undefined): string | null {
  if (!srcset) return null;
  const parts = srcset
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [url, w] = s.split(/\s+/);
      const avif = url.replace(/\.webp$/, '.avif');
      return avif !== url && existsSync(join(PUBLIC, avif.replace(/^\/+/, ''))) ? [avif, w].filter(Boolean).join(' ') : null;
    })
    .filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}
