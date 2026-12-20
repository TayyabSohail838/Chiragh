// The dashboard backend: takes pictures from the four road videos, finds the vehicles and runs the lights.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { createDetector } from './yolo.js';
import { createJunction } from './junction.mjs';

const vendor = path.join(import.meta.dirname, 'model');
const model = JSON.parse(fs.readFileSync(path.join(vendor, 'model.json'), 'utf8')), BYTES = model.size * model.size * 4;
const junction = createJunction(), now = () => performance.now() / 1000;
// The dashboard needs the picture size the model takes.
const state = () => ({ size: model.size, ...junction.state(now()) });

let loading;
async function load() {
  const ort = await import(pathToFileURL(path.join(vendor, 'ort.wasm.min.mjs')).href);
  ort.env.wasm.wasmPaths = pathToFileURL(vendor + path.sep).href;
  ort.env.wasm.numThreads = 1; // The threaded build does not start under Node.
  const session = await ort.InferenceSession.create(fs.readFileSync(path.join(vendor, model.file)), { executionProviders: ['wasm'] });
  return createDetector(ort, session, model);
}
// The model looks at one picture at a time.
let line = Promise.resolve();
const detect = (pixels) => (line = line.catch(() => {}).then(async () => (await (loading ??= load()))(pixels)));

export async function api(req, res, url, headers) {
  const send = (code, body) => res.writeHead(code, { ...headers, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  const road = Number(url.searchParams.get('road') ?? NaN), ok = [0, 1, 2, 3].includes(road);
  try {
    if (req.method === 'GET' && url.pathname === '/api/state') return send(200, state());
    if (req.method === 'DELETE' && url.pathname === '/api/road' && ok) { junction.remove(road); return send(200, state()); }
    if (req.method === 'POST' && url.pathname === '/api/frame' && ok) {
      // This type makes a browser ask first before another website may post here, and we never say yes.
      if (req.headers['content-type'] !== 'application/octet-stream') return send(415, { error: 'Send raw RGBA bytes.' });
      const parts = []; let size = 0;
      for await (const part of req) { size += part.length; if (size > BYTES) return send(413, { error: 'Picture too big.' }); parts.push(part); }
      if (size !== BYTES) return send(400, { error: `The picture must be ${model.size} x ${model.size} RGBA.` });
      const t0 = now(), boxes = await detect(Buffer.concat(parts)), counts = {};
      for (const b of boxes) counts[b.type] = (counts[b.type] ?? 0) + 1;
      junction.see(road, counts, now());
      return send(200, { boxes, ms: Math.round((now() - t0) * 1000), state: state() });
    }
    send(404, { error: 'Not found' });
  } catch (e) { console.error(e); if (!res.headersSent) send(500, { error: 'The backend could not read this picture.' }); }
}
