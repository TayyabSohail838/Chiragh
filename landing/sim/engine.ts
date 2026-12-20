import { CONFIG as C, HALF_ROAD, JUNCTION, STOP_AT } from './config.ts';
import { JUNCTIONS, makeRoute, sample, type Route, type Stop } from './world.ts';

export type Mode = 'ai' | 'fixed';
export type Vehicle = {
  id: number; route: Route; s: number; speed: number; wait: number; next: number; x: number; z: number; angle: number;
  /** How far the car has pulled over for an ambulance. */
  side: number; ambulance?: boolean;
};
export type Junction = { axis: 0 | 1; light: 'green' | 'amber' | 'red'; left: number; granted: number; elapsed: number };
export type Stats = { avgWait: number | null; flow: number; cars: number };
export type Ambulance = {
  /** Seconds since dispatch, and seconds left before it leaves the hospital. */
  age: number; delay: number; id: number; route: Route; cleared: number; total: number;
};
export type Arrival = { seconds: number; stopped: number; mode: Mode };

/** Arrivals per second for each entry. North–south is much busier, which a fixed timer cannot see. */
const RATES = [0.26, 0.2, 0.06, 0.05, 0.24, 0.22, 0.05, 0.07];

/** Ambulance: in from the west, south at the second junction. Passes three junctions. */
export const AMBULANCE_ENTRY = 2;
const AMBULANCE_PLAN = [0, 1, 0] as const;
const AMBULANCE_SPEED = 26;
const AMBULANCE_DELAY = 4.5;
const PRIORITY_DISTANCE = 240;
/** About the driving time between junctions, less the amber and all-red that come first. */
const WAVE_DELAY = (JUNCTION * 2) / C.MAX_SPEED - C.AMBER_TIME - C.ALL_RED_TIME;

export class Engine {
  mode: Mode = 'ai';
  time = 0;
  vehicles: Vehicle[] = [];
  junctions: Junction[] = [0, 1, 0, 1].map((axis) => ({ axis: axis as 0 | 1, light: 'green', left: C.FIXED_GREEN, granted: C.FIXED_GREEN, elapsed: 0 }));
  ambulance: Ambulance | null = null;
  arrival: Arrival | null = null;
  /** Multiplies how many cars arrive. */
  demand = 1;
  max: number;
  private done: { at: number; wait: number; fresh: boolean }[] = [];
  /** Times cars left the city, for the flow figure; a mode change does not clear it. */
  private left: number[] = [];
  private since = 0;
  /** Cars older than this were already on the road at the mode change, so their waits are not averaged. */
  private countFrom = 0;
  private nextId = 1;
  private seed: number;
  private stopped = 0;

  constructor(seed = 7, max = 120) { this.seed = seed; this.max = max; }

  private rand() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  setMode(mode: Mode) {
    this.mode = mode;
    this.done = [];
    this.since = this.time;
    this.countFrom = this.nextId;
    for (const v of this.vehicles) v.wait = 0;
  }

  light(junction: number, dir: number) {
    const j = this.junctions[junction];
    return j.axis === dir % 2 ? j.light : 'red';
  }

  dispatch() {
    if (this.ambulance) return false;
    const route = makeRoute(AMBULANCE_ENTRY, () => this.rand(), [...AMBULANCE_PLAN]);
    this.ambulance = { age: 0, delay: AMBULANCE_DELAY, id: this.nextId++, route, cleared: 0, total: route.stops.length };
    this.arrival = null;
    this.stopped = 0;
    return true;
  }

  vehicle(id: number) { return this.vehicles.find((v) => v.id === id); }

  /** The same city, run ahead with the other controller, to time the ambulance fairly. */
  compare(mode: Mode): number | null {
    if (!this.ambulance) return null;
    const copy = new Engine(this.seed, this.max);
    Object.assign(copy, structuredClone({ ...this }));
    copy.setMode(mode);
    for (let i = 0; i < 20 * 180 && !copy.arrival; i++) copy.step(1 / 20);
    return copy.arrival ? (copy.arrival as Arrival).seconds : null;
  }

  private spawn(dt: number) {
    for (let entry = 0; entry < 8; entry++) {
      if (this.rand() >= RATES[entry] * this.demand * dt || this.vehicles.length >= this.max) continue;
      const route = makeRoute(entry, () => this.rand());
      const p = sample(route, 0);
      if (this.vehicles.some((v) => Math.hypot(v.x - p.x, v.z - p.z) < C.CAR_LENGTH + C.GAP * 2)) continue;
      this.vehicles.push({ id: this.nextId++, route, s: 0, speed: C.MAX_SPEED * 0.8, wait: 0, next: 0, side: 0, ...p });
    }
    const a = this.ambulance;
    if (!a) return;
    a.age += dt;
    if (a.delay > 0 && (a.delay -= dt) <= 0) {
      this.vehicles.push({ id: a.id, route: a.route, s: 0, speed: AMBULANCE_SPEED, wait: 0, next: 0, side: 0, ambulance: true, ...sample(a.route, 0) });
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
      if (v.ambulance && o.side > 1.2) continue; // it drives past cars that have pulled over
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

  /** A right turn crosses the oncoming lanes, so it waits until they are clear. */
  private oncoming(v: Vehicle, stop: Stop) {
    if (stop.turn !== 1) return false;
    const c = JUNCTIONS[stop.junction];
    const from = (stop.dir + 2) % 4;
    return this.vehicles.some((o) => {
      if (o === v) return false;
      const dx = o.x - c.x, dz = o.z - c.z;
      if (Math.abs(dx) > 34 || Math.abs(dz) > 34) return false;
      const next = o.route.stops[o.next];
      const inside = Math.abs(dx) < HALF_ROAD && Math.abs(dz) < HALF_ROAD;
      if (next && next.junction === stop.junction) return next.dir === from && next.turn !== 1 && o.speed > 3 && next.s - o.s < 14;
      const last = o.route.stops[o.next - 1];
      return inside && !!last && last.junction === stop.junction && last.dir === from && last.turn !== 1;
    });
  }

  private drive(dt: number) {
    const amb = this.vehicles.find((v) => v.ambulance);
    for (const v of this.vehicles) {
      let room = this.gapAhead(v);
      const stop = v.route.stops[v.next];
      if (stop) {
        const toLine = stop.s - v.s - C.CAR_LENGTH / 2;
        const light = this.light(stop.junction, stop.dir);
        const canStop = toLine >= (v.speed * v.speed) / (2 * C.BRAKE) - 0.5;
        const hold = light === 'red'
          ? toLine > -1
          : canStop && ((light === 'amber') || (toLine > 0 && !v.ambulance && (this.exitFull(v, stop) || this.oncoming(v, stop))));
        if (hold) room = Math.min(room, Math.max(0, toLine));
        if (v.s > stop.s) {
          v.next++;
          if (v.ambulance && this.ambulance) this.ambulance.cleared = v.next;
        }
      }
      const max = v.ambulance ? AMBULANCE_SPEED : C.MAX_SPEED;
      const target = Math.min(max, Math.sqrt(2 * C.BRAKE * 0.6 * Math.max(0, room)));
      v.speed = target > v.speed ? Math.min(target, v.speed + C.ACCEL * dt) : target;
      v.s += v.speed * dt;
      if (v.speed < 1.5) {
        v.wait += dt;
        if (v.ambulance) this.stopped += dt;
      }
      // Cars just ahead of an ambulance move aside.
      let pull = false;
      if (amb && !v.ambulance) {
        const fx = Math.sin(amb.angle), fz = Math.cos(amb.angle);
        const dx = v.x - amb.x, dz = v.z - amb.z;
        const ahead = dx * fx + dz * fz;
        pull = ahead > -4 && ahead < 45 && Math.abs(dx * fz - dz * fx) < 4 && Math.cos(v.angle - amb.angle) > 0.8;
      }
      v.side = Math.max(0, Math.min(2.6, v.side + (pull ? 6 : -2) * dt));
      Object.assign(v, sample(v.route, v.s));
    }
    this.vehicles = this.vehicles.filter((v) => {
      if (v.s < v.route.length) return true;
      if (v.ambulance && this.ambulance) {
        this.arrival = { seconds: this.ambulance.age - AMBULANCE_DELAY, stopped: this.stopped, mode: this.mode };
        this.ambulance = null;
      } else {
        this.left.push(this.time);
        this.done.push({ at: this.time, wait: v.wait, fresh: v.id >= this.countFrom });
      }
      return false;
    });
  }

  /** Cars queuing on one axis of a junction. */
  queue(junction: number, axis: number) {
    const perDir = [0, 0, 0, 0];
    let wait = 0, n = 0;
    for (const v of this.vehicles) {
      const stop = v.route.stops[v.next];
      if (!stop || stop.junction !== junction || stop.dir % 2 !== axis || stop.s - v.s > 60) continue;
      perDir[stop.dir]++;
      wait += v.wait;
      n++;
    }
    return { count: n, perDir, longest: Math.max(...perDir), avgWait: n ? wait / n : 0, score: n * C.W_QUEUE + (n ? wait / n : 0) * C.W_WAIT };
  }

  greenTime(cars: number) { return Math.min(C.MAX_GREEN, Math.max(C.MIN_GREEN, C.BASE_TIME + cars * C.SECONDS_PER_CAR)); }

  /** The axis an approaching ambulance needs at this junction, if any. Only the AI listens. */
  private priority(junction: number): number | null {
    const a = this.ambulance;
    if (!a || this.mode !== 'ai') return null;
    const v = this.vehicle(a.id);
    const s = v?.s ?? 0;
    for (let i = v?.next ?? 0; i < a.route.stops.length; i++) {
      const stop = a.route.stops[i];
      if (stop.junction === junction && stop.s - s < PRIORITY_DISTANCE) return stop.dir % 2;
    }
    return null;
  }

  private turnGreen(i: number) {
    const j = this.junctions[i];
    j.axis = (1 - j.axis) as 0 | 1;
    j.light = 'green';
    j.elapsed = 0;
    j.granted = j.left = this.mode === 'ai' ? this.greenTime(this.queue(i, j.axis).longest) : C.FIXED_GREEN;
    if (this.mode !== 'ai') return;
    // Green wave: the next junction down this road gets ready to turn green as the cars reach it.
    const n = this.junctions[j.axis === 1 ? i ^ 1 : i ^ 2];
    if (n.axis !== j.axis && n.light === 'green' && n.elapsed > C.MIN_GREEN) n.left = Math.min(n.left, WAVE_DELAY);
  }

  private signals(dt: number) {
    this.junctions.forEach((j, i) => {
      j.left -= dt;
      j.elapsed += dt;
      const other = (1 - j.axis) as 0 | 1;
      const want = this.priority(i);
      if (want !== null && j.light === 'green') {
        if (want === j.axis) { j.left = Math.max(j.left, 2); return; }
        j.left = 0;
      }
      // The AI does not hold a green for an empty road while others wait.
      if (this.mode === 'ai' && want === null && j.light === 'green' && j.elapsed > C.MIN_GREEN
        && this.queue(i, j.axis).count === 0 && this.queue(i, other).count > 0) j.left = 0;
      if (j.left > 0) return;
      if (j.light === 'green') {
        if (this.mode === 'ai' && want === null && this.queue(i, other).score <= this.queue(i, j.axis).score) { j.left = C.MIN_GREEN; return; }
        j.light = 'amber';
        j.left = C.AMBER_TIME;
      } else if (j.light === 'amber') {
        j.light = 'red';
        j.left = C.ALL_RED_TIME;
      } else this.turnGreen(i);
    });
  }

  step(dt: number) {
    this.time += dt;
    this.spawn(dt);
    this.signals(dt);
    this.drive(dt);
  }

  stats(): Stats {
    this.done = this.done.filter((d) => this.time - d.at <= 60);
    this.left = this.left.filter((at) => this.time - at <= 60);
    const span = Math.min(60, this.time);
    const waits = this.done.filter((d) => d.fresh);
    return {
      avgWait: waits.length >= 8 ? waits.reduce((a, d) => a + d.wait, 0) / waits.length : null,
      flow: span >= 10 ? Math.round((this.left.length * 60) / span) : 0,
      cars: this.vehicles.length,
    };
  }
}
