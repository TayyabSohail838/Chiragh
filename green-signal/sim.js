// The crossing. No screen code here, so the page, the tests and the comparison all run the same engine.
// Distances in metres, times in seconds. Cars drive on the left, as in Pakistan.

export const TYPES = {
  // len, wid: size. share: part of the traffic. The shares are our assumption for a Pakistani city, not a measurement.
  motorbike: { len: 2, wid: 0.8, share: 0.5, accel: 2.4, small: true },
  car: { len: 4.2, wid: 1.7, share: 0.31, accel: 1.9 },
  rickshaw: { len: 2.8, wid: 1.4, share: 0.12, accel: 1.4 },
  bus: { len: 9, wid: 2.4, share: 0.04, accel: 1.1 },
  truck: { len: 7.5, wid: 2.3, share: 0.02, accel: 1 },
  donkey_cart: { len: 3.6, wid: 1.5, share: 0.01, accel: 0.8, top: 4 },
  qingqi: { len: 3.4, wid: 1.4, share: 0, accel: 1.4 },
  bicycle: { len: 1.8, wid: 0.6, share: 0, accel: 1, small: true },
  ambulance: { len: 5.4, wid: 2, share: 0, accel: 2.2 },
};
/** Road space one vehicle uses, with the gap around it. Motorbikes fill gaps, so counting by lane does not work here. */
export const areaOf = (type) => { const t = TYPES[type] ?? TYPES.car; return (t.len + 1.5) * (t.wid + 0.5); };
const SECONDS_PER_M2 = 0.09; // Green needed to clear one square metre of waiting traffic on a two-lane road
export const ROADS = ['north', 'east', 'south', 'west'];
export const STOP = 95; // Length of road before the stop line
const HALF = 1.75, MEDIAN = 0.8, BOX = MEDIAN + 4 * HALF + 3; // BOX: centre to stop line
const EXIT = 60, SPEED = 11, TURN_SPEED = 6.5, YELLOW = 3, ALL_RED = 2;
export const GEO = { HALF, MEDIAN, BOX, STOP, EXIT };
export const RULES = { minGreen: 7, maxGreen: 55, maxWait: 90, start: 3, cameraRange: 80, backupGreen: 30 };

/** Same seed, same traffic. Both crossings get exactly the same vehicles. */
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Makes vehicles for each road. rates: vehicles per hour, in the order of ROADS. */
export class Arrivals {
  constructor(seed, rates) { this.rnd = random(seed); this.rates = rates; this.next = ROADS.map((_, i) => this.gap(i)); this.id = 0; }
  gap(i) { return this.rates[i] > 0 ? (-Math.log(1 - this.rnd()) * 3600) / this.rates[i] : Infinity; }
  setRates(rates) { this.rates = rates; this.next = this.next.map((n, i) => (Number.isFinite(n) && rates[i] > 0 ? n : this.gap(i))); }
  step(dt) {
    const out = [];
    for (let i = 0; i < 4; i++) { this.next[i] -= dt; while (this.next[i] <= 0) { this.next[i] += this.gap(i); out.push(this.make(i)); } }
    return out;
  }
  make(road, type) {
    if (!type) { let r = this.rnd(); for (const [k, t] of Object.entries(TYPES)) { if (!t.share) continue; type = k; if ((r -= t.share) < 0) break; } }
    const r = this.rnd(), turn = type === 'ambulance' || r < 0.6 ? 'straight' : r < 0.8 ? 'left' : 'right';
    return { id: ++this.id, road, type, turn, pick: this.rnd(), tint: this.rnd() };
  }
}

/** Where a vehicle is on the screen, for its road, side position and distance travelled. */
const HEAD = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // Direction of travel for each road (y points down)
const leftOf = ([x, y]) => [y, -x];
const curves = new Map();
function curve(road, turn, lat) {
  const key = `${road}${turn}${lat.toFixed(2)}`; if (curves.has(key)) return curves.get(key);
  const d = HEAD[road], l = leftOf(d), off = MEDIAN + lat, at = (a, b, u, v) => [a[0] * u + b[0] * v, a[1] * u + b[1] * v];
  const p0 = at(d, l, -BOX, off), d2 = turn === 'straight' ? d : turn === 'left' ? l : [-l[0], -l[1]], l2 = leftOf(d2), p2 = at(d2, l2, BOX, off);
  const mid = turn === 'straight' ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2] : d[0] ? [p2[0], p0[1]] : [p0[0], p2[1]];
  const pts = []; let len = 0;
  for (let i = 0; i <= 24; i++) { const t = i / 24, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t, x = a * p0[0] + b * mid[0] + c * p2[0], y = a * p0[1] + b * mid[1] + c * p2[1]; if (i) len += Math.hypot(x - pts[i - 1].x, y - pts[i - 1].y); pts.push({ x, y, s: len }); }
  const c = { pts, len, d, l, d2, l2, off }; curves.set(key, c); return c;
}
export function place(v) {
  const s = v.s - TYPES[v.type].len / 2, c = curve(v.road, v.turn, v.lat);
  if (s <= STOP) { const u = -BOX - (STOP - s); return { x: c.d[0] * u + c.l[0] * c.off, y: c.d[1] * u + c.l[1] * c.off, a: Math.atan2(c.d[1], c.d[0]) }; }
  const past = s - STOP;
  if (past < c.len) { let i = 1; while (c.pts[i].s < past) i++; const p = c.pts[i - 1], q = c.pts[i], f = (past - p.s) / (q.s - p.s); return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, a: Math.atan2(q.y - p.y, q.x - p.x) }; }
  const u = BOX + past - c.len; return { x: c.d2[0] * u + c.l2[0] * c.off, y: c.d2[1] * u + c.l2[1] * c.off, a: Math.atan2(c.d2[1], c.d2[0]) };
}

export const areaUsed = (counts) => Object.entries(counts).reduce((sum, [type, n]) => sum + areaOf(type) * n, 0);

/** Seconds of green needed for what the camera counted. Used by the crossing and by the live camera page. */
export const greenFor = (counts) => greenForArea(areaUsed(counts));
export function greenForArea(area) {
  return area ? Math.round(Math.min(RULES.maxGreen, Math.max(RULES.minGreen, RULES.start + area * SECONDS_PER_M2))) : 0;
}

export class Crossing {
  /** mode: 'timer' or 'ai'. green: seconds on the timer, one number or one for each road. miss: part of the vehicles the camera fails to see. */
  constructor(mode, { green = 30, miss = 0.1, seed = 7 } = {}) {
    const fixedGreen = Array.isArray(green) ? green : [green, green, green, green];
    Object.assign(this, { mode, fixedGreen, cameraOk: true, miss, rnd: random(seed), t: 0, vehicles: [], outside: [[], [], [], []], phase: 'green', road: 0, left: fixedGreen[0], gone: 0, redSince: [0, 0, 0, 0], log: [], passed: 0, arrived: 0, waited: 0, longest: 0, wasted: 0, counts: [{}, {}, {}, {}], ambulances: [] });
    if (mode === 'ai') this.left = RULES.minGreen;
  }
  add(list) { for (const a of list) { const v = { ...a, s: 0, v: SPEED * 0.8, born: this.t }; this.arrived++; a.type === 'ambulance' ? this.outside[a.road].unshift(v) : this.outside[a.road].push(v); if (a.type === 'ambulance') this.ambulances.push(v); } }
  get averageWait() { return this.arrived ? this.waited / this.arrived : 0; }
  queue(road) { return this.outside[road].length + this.vehicles.filter((v) => v.road === road && v.s <= STOP && v.v < 1.5).length; }

  /** What the camera on one road sees: vehicles near the line, minus the ones it misses. */
  look(road) {
    const c = {}; for (const v of this.vehicles) { if (v.road !== road || v.s > STOP || v.s < STOP - RULES.cameraRange) continue; v.seen ??= v.type === 'ambulance' || this.rnd() >= this.miss; if (v.seen) c[v.type] = (c[v.type] ?? 0) + 1; } return c;
  }

  // ---- Lights
  /** Without a working camera the AI crossing becomes a normal timer. It never guesses. */
  get thinking() { return this.mode === 'ai' && this.cameraOk; }
  lights() {
    if (this.phase === 'green') {
      const near = this.vehicles.some((v) => v.road === this.road && v.s <= STOP && v.s > STOP - 30);
      const others = ROADS.some((_, i) => i !== this.road && this.queue(i));
      if (!near && others) this.wasted += this.dt;
      if (this.thinking) {
        const on = this.t - this.gone, hurry = this.urgent();
        if (hurry >= 0 && hurry !== this.road && on >= 4) this.left = 0;
        else if (hurry === this.road) this.left = Math.max(this.left, 4);
        else if (others && !near && on >= RULES.minGreen) this.left = 0; // Nobody is left on this road: do not waste green.
        else if (!others && this.left <= 0.5) this.left = 3; // Nobody else is waiting: stay green.
      }
      if (this.left <= 0) { this.phase = 'yellow'; this.left = YELLOW; }
    } else if (this.phase === 'yellow') { if (this.left <= 0) { this.phase = 'red'; this.left = ALL_RED; this.redSince[this.road] = this.t; } }
    else if (this.left <= 0) this.thinking ? this.choose() : this.start((this.road + 1) % 4, this.mode === 'ai' ? RULES.backupGreen : this.fixedGreen[(this.road + 1) % 4], this.mode === 'ai' && 'backup');
  }
  urgent() { return this.vehicles.find((v) => v.type === 'ambulance' && v.s <= STOP && v.s >= STOP - RULES.cameraRange)?.road ?? -1; }
  choose() {
    this.counts = ROADS.map((_, i) => this.look(i));
    const need = this.counts.map(greenFor), red = ROADS.map((_, i) => this.t - this.redSince[i]), hurry = this.urgent();
    let best = -1, why = 'most';
    if (hurry >= 0) { best = hurry; why = 'ambulance'; }
    else {
      // Nobody waits for ever: after maxWait a road goes first, even for one motorbike. A road that looks empty
      // also gets a turn a little later, because the camera may have missed somebody.
      const late = ROADS.map((_, i) => i).filter((i) => i !== this.road && red[i] >= RULES.maxWait + (need[i] ? 0 : 15)).sort((a, b) => red[b] - red[a]);
      if (late.length) { best = late[0]; why = 'late'; }
      else { let top = 0; need.forEach((n, i) => { const score = n && n + red[i] * 0.45; if (score > top) { top = score; best = i; } }); }
    }
    if (best < 0) { best = (this.road + 1) % 4; why = 'empty'; }
    this.start(best, Math.max(RULES.minGreen, need[best]), why);
  }
  start(road, green, why) {
    this.longest = Math.max(this.longest, this.queue(road) ? this.t - this.redSince[road] : 0);
    Object.assign(this, { road, phase: 'green', left: green, gone: this.t });
    if (why) { this.log.unshift({ t: this.t, road, green, why, counts: this.counts[road] }); this.log.length = Math.min(this.log.length, 6); }
  }
  light(road) { return road !== this.road || this.phase === 'red' ? 'red' : this.phase; }

  // ---- Vehicles
  halves(v, at = v.half) { return TYPES[v.type].small ? [at, at] : [at, at + 1]; }
  ahead(v, half, list) {
    const [a, b] = this.halves(v, half); let best = null;
    for (const o of list) { if (o === v || o.s < v.s || (o.s === v.s && o.id > v.id)) continue; const [c, d] = this.halves(o); if (a > d || c > b) continue; if (o.turn !== v.turn && o.s - TYPES[o.type].len > STOP + 5) continue; if (!best || o.s - TYPES[o.type].len < best.s - TYPES[best.type].len) best = o; }
    return best;
  }
  allowed(v) { const small = TYPES[v.type].small; if (v.turn === 'left') return small ? [2, 3] : [2]; if (v.turn === 'right') return small ? [0, 1] : [0]; return small ? [0, 1, 2, 3] : [0, 2]; }
  enter() {
    for (let r = 0; r < 4; r++) {
      const list = this.vehicles.filter((v) => v.road === r), wait = this.outside[r];
      for (let n = 0; n < wait.length && n < 6; n++) {
        const v = wait[n]; let best = -1, room = TYPES[v.type].len + 1.5;
        for (const h of this.allowed(v)) { const o = this.ahead({ ...v, s: 0 }, h, list), gap = o ? o.s - TYPES[o.type].len : 999; if (gap > room + (v.pick * 0.01)) { room = gap; best = h; } }
        if (best < 0) continue;
        v.half = best; v.lat = this.side(v); v.s = 0.01; v.v = Math.min(SPEED * 0.8, Math.max(0, (room - 4) / 1.5)); wait.splice(n--, 1); this.vehicles.push(v); list.push(v);
      }
    }
  }
  side(v) { return (v.half + (TYPES[v.type].small ? 0.5 : 1)) * HALF; }
  step(dt) {
    this.dt = dt; this.t += dt; this.left -= dt; this.lights(); this.enter();
    for (const q of this.outside) this.waited += q.length * dt;
    for (let r = 0; r < 4; r++) {
      const list = this.vehicles.filter((v) => v.road === r).sort((a, b) => b.s - a.s), light = this.light(r);
      for (const v of list) {
        const T = TYPES[v.type], o = this.ahead(v, v.half, list); let gap = o ? o.s - TYPES[o.type].len - v.s : 1e3, lead = o ? o.v : SPEED;
        if (v.s <= STOP && light !== 'green') { const room = STOP - v.s; if ((light === 'red' || room > (v.v * v.v) / 7) && room < gap) { gap = room + 0.6; lead = 0; } }
        // Motorbikes move between the rows to the front, as they do on our roads.
        if (T.small && v.s < STOP - 2 && v.v < 3 && gap < 4) for (const h of this.allowed(v)) {
          if (Math.abs(h - v.half) !== 1) continue; const n = this.ahead(v, h, list); if ((n ? n.s - TYPES[n.type].len - v.s : 99) < gap + 3) continue;
          if (list.some((x) => { if (x === v) return false; const [c, d] = this.halves(x); return h >= c && h <= d && x.s > v.s - T.len - 1 && x.s - TYPES[x.type].len < v.s + 0.5; })) continue; v.half = h; break;
        }
        const top = Math.min(T.top ?? SPEED, v.turn !== 'straight' && v.s > STOP - 12 && v.s < STOP + 22 ? TURN_SPEED : SPEED);
        const want = 0.9 + Math.max(0, v.v * 0.95 + (v.v * (v.v - lead)) / (2 * Math.sqrt(T.accel * 3)));
        v.v = Math.min(Math.max(0, v.v + T.accel * (1 - (v.v / top) ** 4 - (want / Math.max(gap, 0.1)) ** 2) * dt), Math.max(0, gap - 0.15) / dt);
        const before = v.s; v.s += v.v * dt; v.lat += Math.max(-1.6 * dt, Math.min(1.6 * dt, this.side(v) - v.lat));
        if (v.s <= STOP && v.v < 1.5) this.waited += dt;
        if (before <= STOP && v.s > STOP) { this.passed++; v.through = this.t; }
      }
    }
    this.vehicles = this.vehicles.filter((v) => v.s < STOP + 2 * BOX + EXIT);
  }
}

/** Times of day. Vehicles per hour on [north, east, south, west]. The school is on the north road. */
export const SCENES = {
  school_in: { rates: [150, 350, 1150, 350] },
  school_out: { rates: [1150, 350, 150, 350] },
  rush: { rates: [800, 800, 800, 800] },
  night: { rates: [90, 160, 90, 160] },
};
