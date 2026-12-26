import test from 'node:test'; import assert from 'node:assert/strict';
import http from 'node:http';
import { createJunction, roadAt } from '../junction.mjs';
import { api } from '../api.mjs';
import fs from 'node:fs';
const { size } = JSON.parse(fs.readFileSync(new URL('../model/model.json', import.meta.url), 'utf8'));

test('the busiest road goes first, then yellow, red and the next road', () => {
  const j = createJunction(), feed = (t) => { j.see(0, { car: 2 }, t); j.see(2, { car: 12 }, t); };
  feed(0); const first = j.state(0); assert.equal(first.road, 2); assert.equal(first.phase, 'green');
  const seen = [];
  for (let t = 1; t < 150; t++) { feed(t); const s = j.state(t); if (seen.at(-1) !== `${s.road} ${s.phase}`) seen.push(`${s.road} ${s.phase}`); assert.ok(s.roads.filter((r) => r.light !== 'red').length <= 1); }
  assert.deepEqual(seen.slice(0, 3), ['2 green', '2 yellow', '2 red']); assert.ok(seen.includes('0 green'), 'the quiet road gets a turn too');
});
test('an ambulance seen twice goes next', () => {
  const j = createJunction(), feed = (t, amb) => { j.see(0, { car: 12 }, t); j.see(2, amb ? { ambulance: 1 } : {}, t); };
  feed(0); assert.equal(j.state(0).road, 0);
  feed(1, true); assert.equal(j.state(5).phase, 'green'); // Once could be a mistake.
  let s; for (let t = 6; t < 15; t++) { feed(t, true); s = j.state(t); }
  assert.equal(s.road, 2); assert.equal(s.phase, 'green');
});
test('a road with no new picture drops out', () => {
  const j = createJunction(); j.see(1, { car: 3 }, 0); assert.equal(j.state(0).road, 1);
  let s; for (let t = 1; t < 40; t++) s = j.state(t); assert.equal(s.road, null); assert.equal(s.roads[1].live, false);
});
test('one camera: each vehicle belongs to the road it is on, and the middle to none', () => {
  const corners = [[-10, 0], [0, -10], [10, 0], [0, 10]], at = (x, y) => roadAt(x, y, [0, 0], corners);
  assert.deepEqual([at(-8, -8), at(8, -8), at(8, 8), at(-8, 8)], [0, 1, 2, 3]); assert.equal(at(1, 1), -1); assert.equal(at(0, 0), -1);
});
test('the backend takes a picture and answers with what it saw', async () => {
  const server = http.createServer((req, res) => api(req, res, new URL(req.url, 'http://x'), {})).listen(0, '127.0.0.1');
  await new Promise((done) => server.on('listening', done));
  const url = `http://127.0.0.1:${server.address().port}`, post = (body, type = 'application/octet-stream') => fetch(`${url}/api/frame?road=0`, { method: 'POST', headers: { 'content-type': type }, body });
  try {
    assert.equal((await post(new Uint8Array(8))).status, 400);
    assert.equal((await post(new Uint8Array(8), 'text/plain')).status, 415);
    const r = await post(new Uint8Array(size * size * 4)), body = await r.json();
    assert.equal(r.status, 200); assert.deepEqual(body.boxes, []); assert.equal(body.state.roads[0].live, true);
    const whole = (at) => fetch(`${url}/api/junction?at=${at}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array(size * size * 4) });
    assert.equal((await whole('1,2')).status, 400); assert.equal((await whole('1,2,3,4,5,6,7,8,9,x')).status, 400);
    const one = await (await whole('50,50,0,50,50,0,100,50,50,100')).json(); assert.ok(one.state.roads.every((r) => r.live));
  } finally { server.close(); }
});
