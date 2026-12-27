import crypto from 'node:crypto';
import sharp from 'sharp';
import { saveEncryptedFile } from './cryptoVault.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Computes a 64-bit difference hash (dHash) on a 9x8 grayscale raw buffer.
 */
function computeDHash(gray9x8) {
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray9x8[y * 9 + x];
      const right = gray9x8[y * 9 + x + 1];
      bits += left > right ? '1' : '0';
    }
  }
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

/**
 * Computes a 64-bit perceptual DCT hash (pHash) from a 32x32 grayscale buffer.
 * Keeps top-left 8x8 low-frequency coefficients (excluding DC [0,0] for lighting invariance).
 */
function computePHash(gray32) {
  const N = 32;
  const dct = new Float64Array(8 * 8);
  const cosTable = [];
  for (let u = 0; u < 8; u++) {
    const row = new Float64Array(N);
    for (let x = 0; x < N; x++) {
      row[x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N));
    }
    cosTable.push(row);
  }

  // Separable 2D DCT (top-left 8x8 only -> fast in JS)
  const temp = new Float64Array(N * 8);
  for (let y = 0; y < N; y++) {
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      const cosRow = cosTable[u];
      const base = y * N;
      for (let x = 0; x < N; x++) {
        sum += gray32[base + x] * cosRow[x];
      }
      temp[y * 8 + u] = sum;
    }
  }

  const values = [];
  for (let v = 0; v < 8; v++) {
    const cosCol = cosTable[v];
    for (let u = 0; u < 8; u++) {
      let sum = 0;
      for (let y = 0; y < N; y++) {
        sum += temp[y * 8 + u] * cosCol[y];
      }
      dct[v * 8 + u] = sum;
      if (!(u === 0 && v === 0)) values.push(sum);
    }
  }

  values.sort((a, b) => a - b);
  const median = values[Math.floor(values.length / 2)];
  let bits = '';
  for (let i = 0; i < 64; i++) {
    bits += dct[i] > median ? '1' : '0';
  }
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

/**
 * Spatial RGB color signature: divides image into 3 horizontal bands (top/head, mid/torso, bottom)
 * and builds a normalized 48-bin histogram (3 bands × 16 coarse RGB/luma bins).
 */
function computeColorSignature(rgb24x24) {
  const bands = 3;
  const binsPerChannel = 4; // 4^3 would be 64, use coarse RGB+avg vector per band -> 3 * 12 = 36 dims
  const sig = new Array(bands * 12).fill(0);
  const w = 24;
  const h = 24;

  for (let y = 0; y < h; y++) {
    const band = Math.min(bands - 1, Math.floor((y / h) * bands));
    const bandOffset = band * 12;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 3;
      const r = rgb24x24[idx];
      const g = rgb24x24[idx + 1];
      const b = rgb24x24[idx + 2];
      sig[bandOffset + Math.min(binsPerChannel - 1, Math.floor(r / 64))] += 1;
      sig[bandOffset + 4 + Math.min(binsPerChannel - 1, Math.floor(g / 64))] += 1;
      sig[bandOffset + 8 + Math.min(binsPerChannel - 1, Math.floor(b / 64))] += 1;
    }
  }

  // L2 normalize each band
  for (let b = 0; b < bands; b++) {
    const start = b * 12;
    let norm = 0;
    for (let i = 0; i < 12; i++) norm += sig[start + i] * sig[start + i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < 12; i++) sig[start + i] = Number((sig[start + i] / norm).toFixed(5));
  }
  return sig;
}

/**
 * Computes a normalized 16-dim gradient magnitude/orientation descriptor on a 32x32 grayscale buffer.
 */
function computeEdgeSignature(gray32) {
  const bins = new Array(16).fill(0);
  const N = 32;
  for (let y = 1; y < N - 1; y++) {
    const region = y < N / 2 ? 0 : 8; // upper vs lower half
    for (let x = 1; x < N - 1; x++) {
      const gx =
        -gray32[(y - 1) * N + (x - 1)] +
        gray32[(y - 1) * N + (x + 1)] -
        2 * gray32[y * N + (x - 1)] +
        2 * gray32[y * N + (x + 1)] -
        gray32[(y + 1) * N + (x - 1)] +
        gray32[(y + 1) * N + (x + 1)];
      const gy =
        -gray32[(y - 1) * N + (x - 1)] -
        2 * gray32[(y - 1) * N + x] -
        gray32[(y - 1) * N + (x + 1)] +
        gray32[(y + 1) * N + (x - 1)] +
        2 * gray32[(y + 1) * N + x] +
        gray32[(y + 1) * N + (x + 1)];
      const mag = Math.hypot(gx, gy);
      if (mag < 12) continue;
      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI; // unsigned 0..PI
      const bin = Math.min(7, Math.floor((angle / Math.PI) * 8));
      bins[region + bin] += mag;
    }
  }
  const norm = Math.sqrt(bins.reduce((s, v) => s + v * v, 0)) || 1;
  return bins.map((v) => Number((v / norm).toFixed(5)));
}

/**
 * Generates an SVG watermark overlay stamped onto protected previews.
 */
function buildWatermarkSvg(width, height, label = 'PROTECTED • AUTHORIZED REVIEW ONLY') {
  const safeW = Math.max(240, width);
  const safeH = Math.max(180, height);
  const fontSize = Math.max(12, Math.round(safeW / 24));
  return Buffer.from(`
    <svg width="${safeW}" height="${safeH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="rgba(15, 76, 92, 0.14)" />
      <g transform="translate(${safeW / 2}, ${safeH / 2}) rotate(-26)">
        <text x="0" y="-12" text-anchor="middle" font-family="sans-serif" font-weight="700"
          font-size="${fontSize}" fill="rgba(255,255,255,0.78)" letter-spacing="1.5">${label}</text>
        <text x="0" y="${fontSize + 4}" text-anchor="middle" font-family="sans-serif" font-weight="600"
          font-size="${Math.max(10, Math.round(fontSize * 0.7))}" fill="rgba(255,255,255,0.68)">FINDMYFAMILY • DO NOT DISTRIBUTE</text>
      </g>
    </svg>
  `);
}

/**
 * Validates, strips EXIF/GPS metadata, creates protected preview, extracts visual descriptors,
 * and saves both artifacts encrypted at rest (AES-256-GCM).
 */
export async function processAndStorePhoto(rawBuffer, originalMime = '') {
  if (!rawBuffer || rawBuffer.length === 0) {
    throw Object.assign(new Error('Empty image upload'), { statusCode: 400 });
  }
  if (rawBuffer.length > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error('Image exceeds maximum size of 5 MB'), { statusCode: 400 });
  }

  // Inspect actual file bytes (magic bytes via libvips/sharp) — never trust client Content-Type
  let metadata;
  try {
    metadata = await sharp(rawBuffer, { failOnError: true, limitInputPixels: 25_000_000 }).metadata();
  } catch {
    throw Object.assign(new Error('Uploaded file is not a valid image'), { statusCode: 400 });
  }

  if (!ALLOWED_FORMATS.has(metadata.format)) {
    throw Object.assign(
      new Error('Unsupported image format. Only JPEG, PNG, and WebP photos are allowed.'),
      { statusCode: 400 }
    );
  }

  // Re-encode to strip all EXIF, GPS coordinates, camera serials, and embedded payloads
  const sanitizedPipeline = sharp(rawBuffer)
    .rotate() // honors EXIF orientation before stripping
    .resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 });

  const sanitizedOrig = await sanitizedPipeline.toBuffer({ resolveWithObject: true });

  // Create a softly blurred + watermarked preview for restricted volunteer/review views
  const previewW = Math.min(480, sanitizedOrig.info.width);
  const previewH = Math.min(480, sanitizedOrig.info.height);
  const watermark = buildWatermarkSvg(previewW, previewH);
  const previewBuf = await sharp(sanitizedOrig.data)
    .resize({ width: previewW, height: previewH, fit: 'inside' })
    .blur(10)
    .composite([{ input: watermark, blend: 'over' }])
    .webp({ quality: 72 })
    .toBuffer();

  // Extract visual descriptors on the sanitized image
  const gray9x8 = await sharp(sanitizedOrig.data)
    .grayscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer();

  const gray32 = await sharp(sanitizedOrig.data)
    .grayscale()
    .resize(32, 32, { fit: 'fill' })
    .raw()
    .toBuffer();

  const rgb24 = await sharp(sanitizedOrig.data)
    .removeAlpha()
    .resize(24, 24, { fit: 'fill' })
    .raw()
    .toBuffer();

  const dhash = computeDHash(gray9x8);
  const phash = computePHash(gray32);
  const colorSig = computeColorSignature(rgb24);
  const edgeSig = computeEdgeSignature(gray32);
  const sha256 = crypto.createHash('sha256').update(sanitizedOrig.data).digest('hex');

  const fileId = crypto.randomUUID();
  const origKey = `${fileId}_orig.enc`;
  const previewKey = `${fileId}_prev.enc`;

  saveEncryptedFile(origKey, sanitizedOrig.data);
  saveEncryptedFile(previewKey, previewBuf);

  return {
    id: crypto.randomUUID(),
    storageKeyOrig: origKey,
    storageKeyPreview: previewKey,
    mimeType: 'image/webp',
    byteSize: sanitizedOrig.data.length,
    width: sanitizedOrig.info.width,
    height: sanitizedOrig.info.height,
    sha256Hash: sha256,
    phash,
    dhash,
    colorSigJson: JSON.stringify(colorSig),
    edgeSigJson: JSON.stringify(edgeSig),
    originalMimeRejectedIfMismatch: originalMime,
  };
}
