// Small local server for the demo. Usage: npm start, then open http://localhost:4200
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.join(import.meta.dirname, 'web'), port = Number(process.env.PORT ?? 4200);
const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
// The same security headers as the online version.
const secure = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'vercel.json'), 'utf8')).headers[0].headers.map((h) => [h.key.toLowerCase(), h.value]));
http.createServer((req, res) => {
  let file; try { file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { res.writeHead(400).end(); return; }
  if (file === root || file === root + path.sep) file = path.join(root, 'index.html');
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
  const size = fs.statSync(file).size, head = { 'content-type': type[path.extname(file)] ?? 'application/octet-stream', ...secure, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  if (m) { const a = Number(m[1]), b = Math.min(m[2] ? Number(m[2]) : size - 1, size - 1); if (a > b) { res.writeHead(416, { 'content-range': `bytes */${size}` }).end(); return; } res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); fs.createReadStream(file, { start: a, end: b }).pipe(res); return; }
  res.writeHead(200, { ...head, 'content-length': size }); fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Green Signal is running: http://localhost:${port}`));
