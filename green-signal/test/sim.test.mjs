import test from 'node:test'; import assert from 'node:assert/strict';
import { Crossing, Arrivals, SCENES, RULES, STOP, TYPES, ROADS, greenFor, areaOf, place } from '../web/sim.js';
const run = (mode, rates, secs, opts = {}, each) => { const a = new Arrivals(opts.traffic ?? 5, rates), c = new Crossing(mode, opts); for (let t = 0; t < secs; t += 0.1) { c.add(a.step(0.1)); c.step(0.1); each?.(c, a); } return c; };

test('one road at a time is green, and a change always has yellow and all-red', () => {
  for (const mode of ['timer', 'ai']) { let last = null, sinceGreen = 0;
    run(mode, SCENES.rush.rates, 900, {}, (c) => { const on = ROADS.filter((_, r) => c.light(r) !== 'red').length; assert.ok(on <= 1); const g = c.phase === 'green' ? c.road : null; if (g === null) sinceGreen += 0.1; else { if (last !== null && last !== g) assert.ok(sinceGreen >= 4.8, `only ${sinceGreen}s between greens`); last = g; sinceGreen = 0; } }); }
});
test('vehicles on one road never drive through each other', () => {
  run('ai', SCENES.rush.rates, 600, {}, (c) => { for (let r = 0; r < 4; r++) { const v = c.vehicles.filter((x) => x.road === r && x.s < STOP); for (const a of v) for (const b of v) { if (a === b || a.s < b.s) continue; const [p, q] = c.halves(a), [m, n] = c.halves(b); if (p > n || m > q) continue; assert.ok(a.s - TYPES[a.type].len > b.s - 0.3, `${a.type} and ${b.type} overlap`); } } });
});
test('nobody passes a red light', () => { run('ai', SCENES.school_in.rates, 900, {}, (c) => { for (const v of c.vehicles) if (v.through !== undefined && Math.abs(v.through - c.t) < 0.01) assert.notEqual(c.light(v.road), 'red'); }); });
test('a busy road gets more green than a quiet one, inside the limits', () => {
  assert.equal(greenFor({}), 0); assert.equal(greenFor({ motorbike: 1 }), RULES.minGreen); assert.equal(greenFor({ bus: 99 }), RULES.maxGreen);
  assert.ok(greenFor({ car: 20 }) > greenFor({ car: 8 })); assert.ok(areaOf('motorbike') < areaOf('rickshaw') && areaOf('rickshaw') < areaOf('bus'));
});
test('no road waits for ever, even when the camera misses half of the vehicles', () => { for (const s of Object.values(SCENES)) { const c = run('ai', s.rates, 3600, { miss: 0.5 }); assert.ok(c.longest < 190, `${c.longest}`); } });
test('an ambulance crosses sooner with the AI', () => {
  const took = (mode) => { let v; const c = run(mode, SCENES.rush.rates, 600, {}, (c, a) => { if (!v && c.t > 200) { const x = a.make((c.road + 2) % 4, 'ambulance'); c.add([x]); v = c.ambulances[0]; } }); return c.ambulances[0].through - c.ambulances[0].born; };
  assert.ok(took('ai') < took('timer'));
});
test('without a camera it becomes a normal timer, and starts thinking again after repair', () => {
  const greens = []; let last = -1; const c = run('ai', SCENES.school_in.rates, 1200, {}, (c) => { c.cameraOk = c.t < 300 || c.t > 800; if (c.phase === 'green' && c.gone !== last) { last = c.gone; greens.push([c.gone, c.road, c.left]); } });
  const off = greens.filter(([t]) => t > 340 && t < 790); assert.ok(off.length > 8); for (let i = 1; i < off.length; i++) { assert.equal(off[i][1], (off[i - 1][1] + 1) % 4); assert.ok(off[i][2] > 29); }
  assert.notEqual(c.log[0].why, 'backup');
});
test('the two crossings get the same vehicles', () => { const ids = (m) => { const a = new Arrivals(3, SCENES.night.rates), c = new Crossing(m), all = []; for (let t = 0; t < 600; t += 0.1) { const n = a.step(0.1); all.push(...n.map((v) => v.id + v.type + v.road + v.turn)); c.add(n); c.step(0.1); } return all.join(); }; assert.equal(ids('timer'), ids('ai')); });
test('every vehicle has a real place on the screen', () => { run('ai', SCENES.rush.rates, 200, {}, (c) => { for (const v of c.vehicles) { const p = place(v); assert.ok(Number.isFinite(p.x + p.y + p.a)); } }); });
