import { CONFIG as C, HALF_ROAD, STOP_AT } from './config.ts';
import { makeRoute, sample, type Route, type Stop } from './world.ts';

export type Mode = 'ai' | 'fixed';
export type Vehicle = { id: number; route: Route; s: number; speed: number; wait: number; next: number; x: number; z: number; angle: number };
export type Junction = { axis: 0 | 1; light: 'green' | 'amber' | 'red'; left: number };
export type Stats = { avgWait: number | null; flow: number; cars: number };

/** Arrivals per second for each entry. North–south is much busier, which a fixed timer cannot see. */
const RATES = [0.26, 0.2, 0.06, 0.05, 0.24, 0.22, 0.05, 0.07];

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Engine {
  mode: Mode = 'ai';
  time = 0;
  vehicles: Vehicle[] = [];
  junctions: Junction[] = [0, 1, 0, 1].map((axis) => ({ axis: axis as 0 | 1, light: 'green', left: C.FIXED_GREEN }));
  private done: { at: number; wait: number }[] = [];
  private since = 0;
  private nextId = 1;
  private rand: () => number;
  max: number;

  constructor(seed = 7, max = 120) { this.rand = seeded(seed); this.max = max; }

  setMode(mode: Mode) {
    this.mode = mode;
    this.done = [];
    this.since = this.time;
    for (const v of this.vehicles) v.wait = 0;
  }

  light(junction: number, dir: number) {
    const j = this.junctions[junction];
    return j.axis === dir % 2 ? j.light : 'red';
  }

  private spawn(dt: number) {
    for (let entry = 0; entry < 8; entry++) {
      if (this.rand() >= RATES[entry] * dt || this.vehicles.length >= this.max) continue;
      const route = makeRoute(entry, this.rand);
      const p = sample(route, 0);
      if (this.vehicles.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < C.CAR_LENGTH + C.GAP * 2)) continue;
      this.vehicles.push({ id: this.nextId++, route, s: 0, speed: C.MAX_SPEED * 0.8, wait: 0, next: 0, ...p });
    }
  }

  /** Is `o` in the strip of road just in front of `v`? Returns the distance, or null. */
  private ahead(v: Vehicle, o: Vehicle) {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    const dx = o.x - v.x, dz = o.z - v.z;
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0 || ahead > 24 || Math.abs(dx * fz - dz * fx) > 2.6) return null;
    if (Math.cos(o.angle - v.angle) < 0.5) return null; // crossing and oncoming traffic is the signals' job
    return ahead;
  }

  private gapAhead(v: Vehicle) {
    let gap = Infinity;
    for (const o of this.vehicles) {
      if (o === v) continue;
      const d = this.ahead(v, o);
      if (d === null) continue;
      // Two turning cars can each see the other in front. The older one goes first.
      if (v.id < o.id && this.ahead(o, v) !== null) continue;
      gap = Math.min(gap, d - C.CAR_LENGTH - C.GAP);
    }
    return gap;
  }

  /** Keep the junction clear: do not enter if a stopped car fills the way out. */
  private exitFull(v: Vehicle, stop: Stop) {
    const out = sample(v.route, stop.s + STOP_AT + HALF_ROAD + C.CAR_LENGTH);
    return this.vehicles.some((o) => o !== v && o.speed < 2 && Math.hypot(o.x - out.x, o.z - out.z) < C.CAR_LENGTH + C.GAP);
  }

  private drive(dt: number) {
    for (const v of this.vehicles) {
      let room = this.gapAhead(v);
      const stop = v.route.stops[v.next];
      if (stop) {
        const toLine = stop.s - v.s - C.CAR_LENGTH / 2;
        const light = this.light(stop.junction, stop.dir);
        const canStop = toLine >= (v.speed * v.speed) / (2 * C.BRAKE) - 0.5;
        if (light === 'red' ? toLine > -1 : (light === 'amber' && canStop) || (toLine > 0 && canStop && this.exitFull(v, stop))) room = Math.min(room, Math.max(0, toLine));
        if (v.s > stop.s) v.next++;
      }
      const target = Math.min(C.MAX_SPEED, Math.sqrt(2 * C.BRAKE * 0.6 * Math.max(0, room)));
      v.speed = target > v.speed ? Math.min(target, v.speed + C.ACCEL * dt) : target;
      v.s += v.speed * dt;
      if (v.speed < 1.5) v.wait += dt;
      Object.assign(v, sample(v.route, v.s));
    }
    this.vehicles = this.vehicles.filter((v) => {
      if (v.s < v.route.length) return true;
      this.done.push({ at: this.time, wait: v.wait });
      return false;
    });
  }

  /** Cars queuing on one axis of a junction. */
  private queue(junction: number, axis: number) {
    const perDir = [0, 0, 0, 0];
    let wait = 0, n = 0;
    for (const v of this.vehicles) {
      const stop = v.route.stops[v.next];
      if (!stop || stop.junction !== junction || stop.dir % 2 !== axis || stop.s - v.s > 60) continue;
      perDir[stop.dir]++;
      wait += v.wait;
      n++;
    }
    return { count: n, longest: Math.max(...perDir), score: n * C.W_QUEUE + (n ? wait / n : 0) * C.W_WAIT };
  }

  private signals(dt: number) {
    this.junctions.forEach((j, i) => {
      j.left -= dt;
      const other = (1 - j.axis) as 0 | 1;
      // The AI does not hold a green for an empty road while others wait.
      if (this.mode === 'ai' && j.light === 'green' && j.left < this.granted[i] - C.MIN_GREEN
        && this.queue(i, j.axis).count === 0 && this.queue(i, other).count > 0) j.left = 0;
      if (j.left > 0) return;
      if (j.light === 'green') {
        if (this.mode === 'ai' && this.queue(i, other).score <= this.queue(i, j.axis).score) { j.left = C.MIN_GREEN; return; }
        j.light = 'amber';
        j.left = C.AMBER_TIME;
      } else if (j.light === 'amber') {
        j.light = 'red';
        j.left = C.ALL_RED_TIME;
      } else {
        j.axis = other;
        j.light = 'green';
        j.left = this.mode === 'ai' ? (this.granted[i] = this.clampGreen(this.queue(i, other).longest)) : C.FIXED_GREEN;
      }
    });
  }

  private granted = [C.FIXED_GREEN, C.FIXED_GREEN, C.FIXED_GREEN, C.FIXED_GREEN];
  private clampGreen(cars: number) { return Math.min(C.MAX_GREEN, Math.max(C.MIN_GREEN, C.BASE_TIME + cars * C.SECONDS_PER_CAR)); }

  step(dt: number) {
    this.time += dt;
    this.spawn(dt);
    this.signals(dt);
    this.drive(dt);
  }

  stats(): Stats {
    this.done = this.done.filter((d) => this.time - d.at <= 60);
    const span = Math.min(60, this.time - this.since);
    return {
      avgWait: this.done.length >= 8 ? this.done.reduce((a, d) => a + d.wait, 0) / this.done.length : null,
      flow: span >= 10 ? Math.round((this.done.length * 60) / span) : 0,
      cars: this.vehicles.length,
    };
  }
}
