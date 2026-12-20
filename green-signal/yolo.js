// YOLOX-tiny pre- and post-processing, for the backend.

/** Takes a size x size RGBA picture and gives back the vehicles in it, in that picture's pixels. */
export function createDetector(ort, session, { size, classes, cuts, total }) {
  const grid = []; for (const s of [8, 16, 32]) for (let y = 0; y < size / s; y++) for (let x = 0; x < size / s; x++) grid.push(x, y, s);
  const n = size * size, input = new Float32Array(3 * n), lowest = Math.min(...Object.values(cuts));
  return async (px) => {
    for (let i = 0; i < n; i++) { input[i] = px[i * 4 + 2]; input[n + i] = px[i * 4 + 1]; input[2 * n + i] = px[i * 4]; } // Blue, green, red
    const out = (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) }))[session.outputNames[0]].data;
    const found = [];
    for (let i = 0, k = 0; i < grid.length; i += 3, k += 5 + total) {
      if (out[k + 4] < lowest) continue;
      for (const c of Object.keys(classes)) { const score = out[k + 4] * out[k + 5 + Number(c)]; if (score < cuts[classes[c]]) continue; const s = grid[i + 2], w = Math.exp(out[k + 2]) * s, h = Math.exp(out[k + 3]) * s; found.push({ type: classes[c], score, x: (out[k] + grid[i]) * s - w / 2, y: (out[k + 1] + grid[i + 1]) * s - h / 2, w, h }); }
    }
    found.sort((a, b) => b.score - a.score); const keep = [];
    for (const b of found) if (!keep.some((o) => { const w = Math.min(o.x + o.w, b.x + b.w) - Math.max(o.x, b.x), h = Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y); if (w <= 0 || h <= 0) return false; return (w * h) / (o.w * o.h + b.w * b.h - w * h) > 0.45; })) keep.push(b);
    return keep;
  };
}
