import { EDGE, HALF_ROAD, JUNCTION, LANES, STOP_AT } from './config.ts';

export type Point = { x: number; z: number };
/** Travel directions: 0 north (-z), 1 east, 2 south, 3 west. */
export const DIRS: Point[] = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }];
/** -1 left, 0 straight, +1 right */
export type Turn = -1 | 0 | 1;
export type Stop = { s: number; junction: number; dir: number; turn: Turn };
export type Route = { points: Point[]; dist: number[]; stops: Stop[]; length: number; entry: number };

export const JUNCTIONS: Point[] = [
  { x: -JUNCTION, z: -JUNCTION }, { x: JUNCTION, z: -JUNCTION },
  { x: -JUNCTION, z: JUNCTION }, { x: JUNCTION, z: JUNCTION },
];

/** Pakistan drives on the left, so a lane sits to the driver's left of the centre line. */
const left = (dir: number, off: number): Point => ({ x: DIRS[dir].z * off, z: -DIRS[dir].x * off });
const add = (...p: Point[]): Point => p.reduce((a, b) => ({ x: a.x + b.x, z: a.z + b.z }), { x: 0, z: 0 });
const along = (dir: number, d: number): Point => ({ x: DIRS[dir].x * d, z: DIRS[dir].z * d });

const pickTurn = (r: number): Turn => (r < 0.7 ? 0 : r < 0.85 ? -1 : 1);
const laneFor = (turn: Turn, rand: () => number) => (turn === 1 ? LANES[0] : turn === -1 ? LANES[1] : LANES[rand() < 0.5 ? 0 : 1]);

/**
 * entry: 0..7 = travel direction * 2 + which of the two parallel roads.
 * plan: fixed turns to take, one per junction (used by the ambulance). After the plan it goes straight.
 */
export function makeRoute(entry: number, rand: () => number, plan?: Turn[]): Route {
  let dir = Math.floor(entry / 2);
  const line = entry % 2 ? JUNCTION : -JUNCTION;
  const vertical = dir % 2 === 0;
  let hop = 0;
  const turnAt = (i: number) => (plan ? (plan[i] ?? 0) : pickTurn(rand()));
  let turn = turnAt(0);
  let lane = laneFor(turn, rand);
  const start = add(vertical ? { x: line, z: 0 } : { x: 0, z: line }, along(dir, -EDGE), left(dir, lane));
  const points = [start];
  const dist = [0];
  const stops: Stop[] = [];
  const push = (p: Point) => {
    const last = points[points.length - 1];
    dist.push(dist[dist.length - 1] + Math.hypot(p.x - last.x, p.z - last.z));
    points.push(p);
  };

  let pos = start;
  for (; hop < 8; hop++) {
    // The nearest junction ahead on the road we are on.
    const d = DIRS[dir];
    let junction = -1;
    let best = Infinity;
    JUNCTIONS.forEach((j, i) => {
      const ahead = (j.x - pos.x) * d.x + (j.z - pos.z) * d.z;
      const aside = Math.abs((j.x - pos.x) * d.z - (j.z - pos.z) * d.x);
      if (ahead > HALF_ROAD && aside <= HALF_ROAD && ahead < best) { best = ahead; junction = i; }
    });
    if (junction < 0) break;

    const c = JUNCTIONS[junction];
    push(add(c, along(dir, -STOP_AT), left(dir, lane)));
    stops.push({ s: dist[dist.length - 1], junction, dir, turn });
    const enter = add(c, along(dir, -HALF_ROAD), left(dir, lane));
    push(enter);

    const out = (dir + turn + 4) % 4;
    const nextTurn = turnAt(hop + 1);
    const outLane = turn === 0 ? lane : laneFor(nextTurn, rand);
    const exit = add(c, along(out, HALF_ROAD), left(out, outLane));
    if (turn !== 0) {
      const corner = add(c, left(dir, lane), left(out, outLane));
      for (let i = 1; i < 10; i++) {
        const t = i / 10, u = 1 - t;
        push({ x: u * u * enter.x + 2 * u * t * corner.x + t * t * exit.x, z: u * u * enter.z + 2 * u * t * corner.z + t * t * exit.z });
      }
    }
    push(exit);
    pos = exit;
    dir = out;
    lane = turn === 0 ? laneFor(nextTurn, rand) : outLane; // after going straight, drift over on the next block
    turn = nextTurn;
  }
  push(add(pos, along(dir, EDGE - (pos.x * DIRS[dir].x + pos.z * DIRS[dir].z))));
  return { points, dist, stops, length: dist[dist.length - 1], entry };
}

export function sample(route: Route, s: number) {
  const { points, dist } = route;
  let i = 1;
  while (i < dist.length - 1 && dist[i] < s) i++;
  const a = points[i - 1], b = points[i];
  const t = Math.min(1, Math.max(0, (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1)));
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle: Math.atan2(b.x - a.x, b.z - a.z) };
}
