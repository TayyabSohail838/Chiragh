// The backend for the dashboard. It has no pages of its own: run the app in ../landing for those.
import http from 'node:http';
import { api } from './api.mjs';
const port = Number(process.env.PORT ?? 4200), headers = { 'x-content-type-options': 'nosniff' };
http.createServer((req, res) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
  api(req, res, url, headers);
}).listen(port, '127.0.0.1', () => console.log(`Green Signal backend is running on port ${port}`));
