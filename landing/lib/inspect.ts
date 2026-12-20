import { CONFIG as C, EDGE, HALF_ROAD, JUNCTION } from '../sim/config.ts';
import type { Engine, Vehicle } from '../sim/engine.ts';
import { DIRS, JUNCTIONS } from '../sim/world.ts';
import type { CardData, Selection } from '../store/useSim.ts';

const NAMES = ['North', 'East', 'South', 'West'];
/** Traffic heading in `dir` comes from the opposite side. */
export const fromName = (dir: number) => NAMES[(dir + 2) % 4];
export const axisName = (axis: number) => (axis === 0 ? 'North–South' : 'East–West');
export const sensorName = (id: number) => `${fromName(id % 4)[0]}-${Math.floor(id / 4) + 1}`;

/** One signal head and one sensor per direction of travel per junction; id = junction * 4 + dir. */
const roadside = (back: number) =>
  JUNCTIONS.flatMap((c, junction) =>
    DIRS.map((d, dir) => ({ junction, dir, x: c.x - d.x * back + d.z * 14.5, z: c.z - d.z * back - d.x * 14.5 })),
  );
export const HEADS = roadside(14);
export const SENSORS = roadside(21);
export const HEAD_Y = 8;
export const SENSOR_Y = 11;

export const CENTER = { x: 0, z: 0, w: 18, h: 36, d: 18 };

/** Each of the four roads is cut into three stretches by its two junctions; id = road * 3 + part. */
const PARTS = [[-EDGE, -JUNCTION - HALF_ROAD], [-JUNCTION + HALF_ROAD, JUNCTION - HALF_ROAD], [JUNCTION + HALF_ROAD, EDGE]];
export const ROADS = [-JUNCTION, JUNCTION, -JUNCTION, JUNCTION].flatMap((line, road) =>
  PARTS.map(([a, b]) =>
    road < 2
      ? { vertical: true, x: line, z: (a + b) / 2, w: HALF_ROAD * 2, d: b - a }
      : { vertical: false, x: (a + b) / 2, z: line, w: b - a, d: HALF_ROAD * 2 },
  ),
);

export function roadAt(x: number, z: number) {
  return ROADS.findIndex((r) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2);
}

export function roadStats(engine: Engine, id: number) {
  const r = ROADS[id];
  const cars = engine.vehicles.filter((v) => Math.abs(v.x - r.x) <= r.w / 2 && Math.abs(v.z - r.z) <= r.d / 2);
  const capacity = (4 * (r.vertical ? r.d : r.w)) / (C.CAR_LENGTH + C.GAP);
  return {
    cars: cars.length,
    queue: cars.filter((v) => v.speed < 1.5).length,
    wait: cars.length ? cars.reduce((a, v) => a + v.wait, 0) / cars.length : 0,
    density: Math.min(1, cars.length / capacity),
  };
}

/** What the controller could see when a junction last turned green. */
export type Decision = { axis: 0 | 1; granted: number; perDir: number[]; mode: Engine['mode'] };

/** Call after every step: records the counts behind each new green. */
export function recordDecisions(engine: Engine, log: (Decision | null)[]) {
  engine.junctions.forEach((j, i) => {
    if (j.light !== 'green' || j.elapsed !== 0) return;
    const a = engine.queue(i, 0).perDir, b = engine.queue(i, 1).perDir;
    log[i] = { axis: j.axis, granted: j.granted, perDir: a.map((n, d) => n + b[d]), mode: engine.mode };
  });
}

const cars = (n: number) => `${n} car${n === 1 ? '' : 's'}`;

export function reason(engine: Engine, junction: number, d: Decision | null) {
  if (engine.mode === 'fixed') return `Fixed timer: every light gets ${C.FIXED_GREEN}s green, however many cars are waiting.`;
  const amb = engine.ambulance && engine.vehicle(engine.ambulance.id);
  const stop = amb && amb.route.stops[amb.next];
  if (stop && stop.junction === junction) return `An ambulance is coming from the ${fromName(stop.dir)}, so ${axisName(stop.dir % 2)} gets priority.`;
  if (!d || d.mode !== 'ai') return 'The AI will set the next green from the cars waiting on each side.';
  // Directions: the busier side of the chosen axis against the busier side of the other one.
  const busiest = (axis: number) => (d.perDir[axis] >= d.perDir[axis + 2] ? axis : axis + 2);
  const win = busiest(d.axis), lose = busiest(1 - d.axis);
  return `At the last change ${fromName(win)} had ${cars(d.perDir[win])} waiting, ${fromName(lose)} had ${d.perDir[lose]}, so ${axisName(d.axis)} got ${Math.round(d.granted)}s green.`;
}

/** Cars waiting on each side of a junction, listed North, East, South, West. */
export function sides(engine: Engine, junction: number) {
  const a = engine.queue(junction, 0).perDir, b = engine.queue(junction, 1).perDir;
  return NAMES.map((label, side) => {
    const dir = (side + 2) % 4;
    return { label, value: a[dir] + b[dir] };
  });
}

const laneName = (v: Vehicle) => {
  const vertical = Math.abs(Math.cos(v.angle)) > 0.7;
  const offset = vertical ? Math.abs(Math.abs(v.x) - JUNCTION) : Math.abs(Math.abs(v.z) - JUNCTION);
  const dir = (Math.round((Math.PI - v.angle) / (Math.PI / 2)) + 4) % 4;
  return `From ${fromName(dir)} · ${offset > 6 ? 'outer' : 'inner'}`;
};

export type Extra = { decisions: (Decision | null)[]; fixedSeconds: number | null };

/** The holo card for the selected object, or null if it has left the city. */
export function buildCard(engine: Engine, s: Selection, extra: Extra): CardData | null {
  if (s.kind === 'car') {
    const v = engine.vehicle(s.id);
    if (!v) return null;
    const stop = v.route.stops[v.next];
    const seen = stop && stop.s - v.s <= 60;
    const waiting = v.speed < 1.5;
    return {
      title: `Vehicle #${String(v.id).padStart(3, '0')}`,
      rows: [
        { label: 'Status', value: v.side > 0.5 ? 'Making way' : waiting ? 'Waiting' : 'Moving', tone: v.side > 0.5 ? 'warn' : waiting ? 'bad' : 'good' },
        { label: 'Wait', value: `${v.wait.toFixed(1)} s` },
        { label: 'Speed', value: `${Math.round(v.speed * 3.6)} km/h` },
        { label: 'Lane', value: laneName(v) },
        { label: 'Seen by', value: seen ? `Sensor ${sensorName(stop.junction * 4 + stop.dir)}` : '—' },
      ],
    };
  }
  if (s.kind === 'signal') {
    const { junction } = HEADS[s.id];
    const j = engine.junctions[junction];
    const bars = sides(engine, junction);
    const max = Math.max(8, ...bars.map((b) => b.value));
    const tone = j.light === 'green' ? 'good' : j.light === 'amber' ? 'warn' : 'bad';
    return {
      title: `Signal · J${junction + 1}`,
      rows: [{ label: 'Phase', value: j.light === 'red' ? 'All red' : `${axisName(j.axis)} ${j.light}`, tone }],
      bars: bars.map((b) => ({ ...b, max })),
      ring: { left: Math.max(0, j.left), total: Math.max(j.left, j.light === 'green' ? j.granted : j.light === 'amber' ? C.AMBER_TIME : C.ALL_RED_TIME), tone },
      note: reason(engine, junction, extra.decisions[junction]),
    };
  }
  if (s.kind === 'road') {
    const r = roadStats(engine, s.id);
    return {
      title: `Road · ${ROADS[s.id].vertical ? 'North–South' : 'East–West'}`,
      rows: [
        { label: 'Cars', value: String(r.cars) },
        { label: 'Queue', value: cars(r.queue), tone: r.queue > 4 ? 'bad' : undefined },
        { label: 'Avg wait', value: `${r.wait.toFixed(1)} s` },
        { label: 'Density', value: `${Math.round(r.density * 100)}%` },
      ],
      bars: [{ label: 'Density', value: Math.round(r.density * 100), max: 100 }],
    };
  }
  if (s.kind === 'ambulance') {
    const a = engine.ambulance;
    if (!a) return null;
    const v = engine.vehicle(a.id);
    return {
      title: 'Ambulance',
      rows: [
        { label: 'Status', value: v ? (v.speed < 1.5 ? 'Stopped' : 'On the way') : 'Leaving hospital', tone: v && v.speed < 1.5 ? 'bad' : 'good' },
        { label: 'ETA', value: `about ${Math.ceil((a.route.length - (v?.s ?? 0)) / 26 + Math.max(0, a.delay))} s` },
        { label: 'Signals', value: `${a.cleared}/${a.total} cleared` },
        ...(extra.fixedSeconds === null ? [] : [{ label: 'Trip on fixed', value: `${Math.round(extra.fixedSeconds)} s` }]),
      ],
      note: engine.mode === 'ai' ? 'Signals ahead turn green before it arrives.' : 'The fixed timer does not react: it waits at red.',
    };
  }
  if (s.kind === 'sensor') {
    const sensor = SENSORS[s.id];
    const n = engine.queue(sensor.junction, sensor.dir % 2).perDir[sensor.dir];
    return {
      title: `Sensor ${sensorName(s.id)}`,
      rows: [
        { label: 'Tracking', value: cars(n) },
        { label: 'Watches', value: `${fromName(sensor.dir)} side, J${sensor.junction + 1}` },
      ],
      note: 'Simulated camera. AI vision shows what every sensor counts.',
      vision: true,
    };
  }
  const stats = engine.stats();
  return {
    title: 'Green Signal Control Center',
    rows: [
      { label: 'Junctions', value: '4' },
      { label: 'Controller', value: engine.mode === 'ai' ? 'AI' : 'Fixed timer' },
      { label: 'Cars in city', value: String(stats.cars) },
      { label: 'Avg wait', value: stats.avgWait === null ? 'measuring' : `${stats.avgWait.toFixed(1)} s` },
    ],
    note: 'This is a simulation running in your browser, not a real control room.',
  };
}
