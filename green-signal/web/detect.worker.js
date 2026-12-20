// YOLOX (Apache 2.0) in the browser. The video never leaves the laptop.
import * as ort from './vendor/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(6, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 2)) : 1;
let classes, cuts, total, session, size, grid, canvas, ctx, input;
self.onmessage = async ({ data }) => {
  try {
    if (data.model) {
      ({ size, classes, cuts, total } = data); session = await ort.InferenceSession.create(data.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      grid = []; for (const s of [8, 16, 32]) for (let y = 0; y < size / s; y++) for (let x = 0; x < size / s; x++) grid.push(x, y, s);
      canvas = new OffscreenCanvas(size, size); ctx = canvas.getContext('2d', { willReadFrequently: true }); input = new Float32Array(3 * size * size);
      return postMessage({ ready: true, threads: ort.env.wasm.numThreads });
    }
    const t0 = performance.now(), { frame } = data, lowest = Math.min(...Object.values(cuts)), r = Math.min(size / frame.width, size / frame.height);
    ctx.fillStyle = 'rgb(114,114,114)'; ctx.fillRect(0, 0, size, size);
    // data.dim copies night, rain or fog: darker, less contrast and blurred.
    ctx.filter = data.filter || 'none'; ctx.drawImage(frame, 0, 0, frame.width * r, frame.height * r); ctx.filter = 'none'; frame.close();
    const px = ctx.getImageData(0, 0, size, size).data, n = size * size;
    for (let i = 0; i < n; i++) { input[i] = px[i * 4 + 2]; input[n + i] = px[i * 4 + 1]; input[2 * n + i] = px[i * 4]; } // Blue, green, red
    const out = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) }))[session.outputNames[0]].data;
    const found = [];
    for (let i = 0, k = 0; i < grid.length; i += 3, k += 5 + total) {
      if (out[k + 4] < lowest) continue;
      for (const c of Object.keys(classes)) { const score = out[k + 4] * out[k + 5 + Number(c)]; if (score < cuts[classes[c]]) continue; const s = grid[i + 2], w = Math.exp(out[k + 2]) * s / r, h = Math.exp(out[k + 3]) * s / r; found.push({ type: classes[c], score, x: (out[k] + grid[i]) * s / r - w / 2, y: (out[k + 1] + grid[i + 1]) * s / r - h / 2, w, h }); }
    }
    found.sort((a, b) => b.score - a.score); const keep = [];
    for (const b of found) if (!keep.some((o) => { const w = Math.min(o.x + o.w, b.x + b.w) - Math.max(o.x, b.x), h = Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y); if (w <= 0 || h <= 0) return false; return (w * h) / (o.w * o.h + b.w * b.h - w * h) > 0.45; })) keep.push(b);
    postMessage({ boxes: keep, ms: Math.round(performance.now() - t0), id: data.id });
  } catch (e) { postMessage({ error: String(e?.message ?? e), id: data.id }); }
};
