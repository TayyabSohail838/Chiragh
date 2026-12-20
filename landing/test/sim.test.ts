import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, type Mode } from '../sim/engine.ts';
import { CONFIG } from '../sim/config.ts';

function run(mode: Mode, seed: number) {
  const e = new Engine(seed);
  e.setMode(mode);
  let wait = 0, samples = 0, flow = 0, stuck = 0;
  for (let i = 0; i < 60 * 600; i++) {
    e.step(1 / 60);
    if (i % 60 === 0 && i > 60 * 120) {
      const s = e.stats();
      if (s.avgWait !== null) { wait += s.avgWait; flow += s.flow; samples++; }
      stuck = Math.max(stuck, ...e.vehicles.map((v) => v.wait));
    }
  }
  return { wait: wait / samples, flow: flow / samples, stuck };
}

test('AI waits less than the fixed timer, and nobody is stuck', () => {
  for (const seed of [1, 2, 3]) {
    const ai = run('ai', seed), fixed = run('fixed', seed);
    console.log(seed, { ai, fixed });
    assert.ok(ai.wait < fixed.wait);
    assert.ok(ai.stuck < 240, 'a car never moved on');
  }
});

test('green stays within limits', () => {
  const e = new Engine(5);
  for (let i = 0; i < 60 * 300; i++) {
    e.step(1 / 60);
    for (const j of e.junctions) assert.ok(j.left <= CONFIG.MAX_GREEN);
  }
});

test('the ambulance arrives, and never stops under AI', () => {
  const rows = [];
  for (let seed = 1; seed <= 12; seed++) {
    const e = new Engine(seed);
    for (let i = 0; i < 60 * (90 + seed * 3); i++) e.step(1 / 60);
    e.dispatch();
    const fixed = e.compare('fixed');
    for (let i = 0; i < 60 * 180 && !e.arrival; i++) e.step(1 / 60);
    assert.ok(e.arrival, `seed ${seed}: never arrived`);
    assert.ok(fixed !== null, `seed ${seed}: never arrived with the fixed timer`);
    rows.push({ seed, ai: +e.arrival.seconds.toFixed(1), stopped: +e.arrival.stopped.toFixed(1), fixed: +fixed.toFixed(1) });
  }
  console.table(rows);
  assert.ok(rows.every((r) => r.stopped < 0.1));
});
