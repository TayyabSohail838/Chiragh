import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

export interface ModelInfo {
  version: string; size: number; referThreshold: number; qualityThreshold: number;
  clinicallyValidated: boolean; trainedOn: string[]; externalTest: string; validatedCameras: string[];
  metrics: unknown; sha256: string;
}
export interface Prediction { refer: number; quality: number; heatmap: Float32Array; heatmapSize: [number, number] }
export interface EyeModel { info: ModelInfo; predict(rgb: Buffer): Promise<Prediction> }

/** Returns null if no model is installed. Photos then wait for a doctor; we never invent a result. */
export async function loadEyeModel(dir: string): Promise<EyeModel | null> {
  const file = join(dir, 'model.onnx'), infoFile = join(dir, 'model.json');
  if (!existsSync(file) || !existsSync(infoFile)) return null;
  const info = JSON.parse(readFileSync(infoFile, 'utf8')) as ModelInfo;
  if (createHash('sha256').update(readFileSync(file)).digest('hex') !== info.sha256)
    throw new Error('model.onnx does not match model.json. Copy both files from the same training run.');
  const ort = await import('onnxruntime-node');
  const session = await ort.InferenceSession.create(file);
  const n = info.size;
  return {
    info,
    async predict(rgb) {
      const x = new Float32Array(3 * n * n);
      for (let i = 0, p = n * n; i < p; i++) {
        x[i] = rgb[i * 3]! / 255; x[i + p] = rgb[i * 3 + 1]! / 255; x[i + 2 * p] = rgb[i * 3 + 2]! / 255;
      }
      const out = await session.run({ image: new ort.Tensor('float32', x, [1, 3, n, n]) });
      const h = out.heatmap!;
      return {
        refer: (out.refer!.data as Float32Array)[0]!, quality: (out.quality!.data as Float32Array)[0]!,
        heatmap: h.data as Float32Array, heatmapSize: [h.dims[1]!, h.dims[2]!] as [number, number],
      };
    },
  };
}

export interface Prepared { rgb: Buffer; size: number; problem: string | null }

/** Keep in step with prepare() in training/train_dr.py: shrink, crop black border, pad to square, resize. */
export async function preparePhoto(file: Buffer, size: number): Promise<Prepared> {
  const { data, info } = await sharp(file, { limitInputPixels: 60_000_000 })
    .rotate().removeAlpha().toColourspace('srgb')
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true, kernel: 'linear' })
    .raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const rows = new Uint32Array(h), cols = new Uint32Array(w);
  let lit = 0, sum = 0, red = 0, blue = 0, clipped = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += c) {
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
    if (Math.max(r, g, b) <= 20) continue;
    rows[y]!++; cols[x]!++; lit++; sum += (r + g + b) / 3; red += r; blue += b;
    if (r > 250 && g > 250 && b > 250) clipped++;
  }
  const span = (a: Uint32Array, n: number) => {
    const first = a.findIndex((v) => v / n > 0.02), last = a.findLastIndex((v) => v / n > 0.02);
    return [first, last - first + 1] as const;
  };
  let [top, ch] = span(rows, w), [left, cw] = span(cols, h);
  if (top < 0 || left < 0 || ch <= 50 || cw <= 50) { top = 0; left = 0; ch = h; cw = w; }
  const m = Math.max(cw, ch);
  const square = await sharp(data, { raw: { width: w, height: h, channels: c } })
    .extract({ left, top, width: cw, height: ch })
    .extend({
      top: Math.floor((m - ch) / 2), bottom: m - ch - Math.floor((m - ch) / 2),
      left: Math.floor((m - cw) / 2), right: m - cw - Math.floor((m - cw) / 2), background: '#000',
    }).raw().toBuffer();
  const rgb = await sharp(square, { raw: { width: m, height: m, channels: c } }).resize(size, size, { kernel: 'linear' }).raw().toBuffer();

  // Simple checks that catch photos which clearly are not a usable retina, before the AI sees them.
  let problem: string | null = null;
  if (Math.min(cw, ch) < 300) problem = 'The photo is too small. Move closer or use a higher resolution.';
  else if (!lit || sum / lit < 25) problem = 'The photo is too dark.';
  else if (clipped / lit > 0.2) problem = 'There is too much glare.';
  else if (red / lit < (blue / lit) * 1.15) problem = 'This does not look like a photo of the back of the eye.';
  else if ((await sharpness(rgb, size)) < 1.5) problem = 'The photo is blurred. Hold steady and focus again.';
  return { rgb, size, problem };
}

/** Average edge strength in the central area. Very low means badly out of focus. */
async function sharpness(rgb: Buffer, n: number): Promise<number> {
  const g = await sharp(rgb, { raw: { width: n, height: n, channels: 3 } }).extractChannel(1).raw().toBuffer();
  let s = 0, k = 0;
  for (let y = n >> 2; y < n - (n >> 2); y++) for (let x = n >> 2; x < n - (n >> 2); x++) {
    const i = y * n + x;
    s += Math.abs(4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - n]! - g[i + n]!); k++;
  }
  return s / k;
}

/** Draws the model's heatmap over the photo, so the doctor can see what influenced the result. */
export async function drawHeatmap(photo: Prepared, p: Prediction): Promise<Buffer> {
  const [h, w] = p.heatmapSize;
  const max = Math.max(...p.heatmap, 1e-6);
  const small = Buffer.from(Uint8Array.from(p.heatmap, (v) => Math.round((v / max) * 255)));
  const n = photo.size;
  const mask = await sharp(small, { raw: { width: w, height: h, channels: 1 } }).resize(n, n, { kernel: 'cubic' }).extractChannel(0).raw().toBuffer();
  const out = Buffer.from(photo.rgb);
  for (let i = 0; i < n * n; i++) {
    const a = (mask[i]! / 255) ** 1.5 * 0.55;
    out[i * 3] = out[i * 3]! * (1 - a) + 255 * a;
    out[i * 3 + 1] = out[i * 3 + 1]! * (1 - a) + 220 * a;
    out[i * 3 + 2] = out[i * 3 + 2]! * (1 - a);
  }
  return sharp(out, { raw: { width: n, height: n, channels: 3 } }).jpeg({ quality: 88 }).toBuffer();
}
