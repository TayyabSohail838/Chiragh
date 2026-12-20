// Harder checks from the QA round. "todo" = a known problem that is not fixed yet: it shows in the list but does not fail npm test.
// When a problem is fixed, remove its todo so that it can never come back.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Crossing, Arrivals, SCENES, RULES, STOP, TYPES, place } from '../web/sim.js';
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const halfHour = (mode, rates, seed, opts = {}) => { const a = new Arrivals(seed, rates), c = new Crossing(mode, opts); for (let i = 0; i < 9000; i++) { c.add(a.step(0.2)); c.step(0.2); } return c; };
const corners = (v) => { const p = place(v), T = TYPES[v.type], c = Math.cos(p.a), s = Math.sin(p.a); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [p.x + (c * a * T.len - s * b * T.wid) / 2, p.y + (s * a * T.len + c * b * T.wid) / 2]); };
/** Do two vehicle bodies overlap by more than 15 cm? */
const touch = (A, B) => { for (const P of [A, B]) for (let i = 0; i < 2; i++) { const x = P[i + 1][0] - P[i][0], y = P[i + 1][1] - P[i][1], n = Math.hypot(x, y), on = (Q) => Q.map((q) => (q[0] * x + q[1] * y) / n), a = on(A), b = on(B); if (Math.min(...a) >= Math.max(...b) - 0.15 || Math.min(...b) >= Math.max(...a) - 0.15) return false; } return true; };

test('nobody crosses the stop line on red, two hours in every scene', () => {
  for (const { rates } of Object.values(SCENES)) { const a = new Arrivals(9, rates), c = new Crossing('ai'); for (let i = 0; i < 72000; i++) { c.add(a.step(0.1)); const before = c.vehicles.filter((v) => v.s <= STOP); c.step(0.1); for (const v of before) if (v.s > STOP) assert.notEqual(c.light(v.road), 'red'); } }
});
test('two ambulances on different roads both get through quickly', () => {
  const a = new Arrivals(5, SCENES.rush.rates), c = new Crossing('ai'); for (let i = 0; i < 4000; i++) { c.add(a.step(0.1)); if (i === 2000) c.add([a.make(1, 'ambulance'), a.make(3, 'ambulance')]); c.step(0.1); }
  for (const v of c.ambulances) assert.ok(v.through - v.born < 40);
});
const inNotebook = (nb, files) => { const cells = JSON.parse(read(`../training/${nb}.ipynb`)).cells.map((c) => c.source.join('')); for (const f of files) assert.ok(cells.some((c) => c.endsWith(read(`../training/${f}`).replace(/\r\n/g, '\n'))), `${nb}: ${f} is old, run build_kaggle.mjs again`); };
test('the round 2 notebook holds the newest training code', () => inNotebook('kaggle_round2', ['common.py', 'cameras.py', 'train.py']));
test('the round 1 notebooks hold the newest training code', { todo: 'train.py changed after these two notebooks were made' }, () => { for (const nb of ['kaggle_train', 'kaggle_rehearsal']) inNotebook(nb, ['common.py', 'prepare.py', 'train.py']); });
test('every class in web/vendor/model.json has a size and a confidence limit', () => {
  const m = JSON.parse(read('../web/vendor/model.json')); for (const n of Object.values(m.classes)) { assert.ok(TYPES[n], `no size for ${n}`); assert.ok(m.cuts[n] > 0, `no limit for ${n}`); }
});

test('the app knows every class name that training uses', { todo: 'the trained model says motorcycle and auto_rickshaw, the app says motorbike and rickshaw' }, () => {
  const names = [.../^NAMES = \[(.*)\]/m.exec(read('../training/prepare.py'))[1].matchAll(/'(\w+)'/g)].map((m) => m[1]); assert.deepEqual(names.filter((n) => !TYPES[n]), []);
});
test('a camera that is on but blind is never much worse than the normal timer', { todo: 'the 30 second backup starts only when the camera is off, not when fog hides the traffic' }, () => {
  for (const [n, { rates }] of Object.entries(SCENES)) { const ai = halfHour('ai', rates, 5, { miss: 1 }).averageWait, timer = halfHour('timer', rates, 5).averageWait; assert.ok(ai < timer * 1.2, `${n}: ${ai.toFixed(0)} s, normal timer ${timer.toFixed(0)} s`); }
});
test('vehicles from different roads never touch inside the crossing', { todo: 'slow vehicles are still inside when the next road gets green' }, () => {
  const a = new Arrivals(5, SCENES.rush.rates), c = new Crossing('ai'), hits = new Set();
  for (let i = 0; i < 36000; i++) { c.add(a.step(0.1)); c.step(0.1); if (i % 2) continue; const b = c.vehicles.filter((v) => v.s > STOP).map((v) => [v, corners(v)]); for (let x = 0; x < b.length; x++) for (let y = x + 1; y < b.length; y++) if (b[x][0].road !== b[y][0].road && touch(b[x][1], b[y][1])) hits.add(`${b[x][0].type}+${b[y][0].type} ${b[x][0].id}-${b[y][0].id}`); }
  assert.equal(hits.size, 0, `${hits.size} crashes in one hour`);
});
