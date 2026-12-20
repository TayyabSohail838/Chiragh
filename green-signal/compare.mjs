// Runs the same hour of made-up traffic through both crossings and prints the average wait. Usage: npm run compare
import fs from 'node:fs';
import { Crossing, Arrivals, SCENES } from './web/sim.js';
const HOUR = 3600, SEEDS = 10, dt = 0.2;
const run = (opts, rates, seed) => { const a = new Arrivals(seed, rates), c = new Crossing(...opts); for (let t = 0; t < HOUR; t += dt) { c.add(a.step(dt)); c.step(dt); } return c; };
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length, only = process.argv[2], out = {};
for (const [name, { rates }] of Object.entries(SCENES)) {
  if (only && only !== name) continue;
  const many = (opts, n = SEEDS) => Array.from({ length: n }, (_, s) => run(opts, rates, 100 + s)), wait = (r) => Math.round(mean(r.map((c) => c.averageWait)) * 10) / 10;
  // "Set by an expert": green shared out by the real traffic of this hour, trying several cycle lengths. A real timer would need this redone for every hour.
  let expert = { wait: Infinity }; const total = rates.reduce((a, b) => a + b);
  for (const all of [40, 60, 80, 100, 120, 150]) { const green = rates.map((r) => Math.max(7, Math.round((all * r) / total))), w = wait(many(['timer', { green }], 3)); if (w < expert.wait) expert = { wait: w, green }; }
  const timer = many(['timer', { green: 30 }]), ai = many(['ai', {}]), expertRuns = many(['timer', { green: expert.green }]), waste = (r) => Math.round(mean(r.map((c) => c.wasted)) / 60);
  out[name] = { timer: wait(timer), expert: wait(expertRuns), expertGreen: expert.green.join('/'), ai: wait(ai), aiMiss30: wait(many(['ai', { miss: 0.3 }])), aiMiss50: wait(many(['ai', { miss: 0.5 }])), aiBetterInRuns: ai.filter((c, i) => c.averageWait < timer[i].averageWait).length + '/' + SEEDS, longestRedTimer: Math.round(Math.max(...timer.map((c) => c.longest))), longestRedAi: Math.round(Math.max(...ai.map((c) => c.longest))), emptyGreenMinutesTimer: waste(timer), emptyGreenMinutesAi: waste(ai) };
}
if (only) console.log(JSON.stringify(out)); else { fs.writeFileSync(new URL('./web/results.json', import.meta.url), JSON.stringify(out, null, 1)); console.log('Average wait for each vehicle in seconds. One hour, ' + SEEDS + ' sets of made-up traffic. Saved in web/results.json.'); console.table(out); }
