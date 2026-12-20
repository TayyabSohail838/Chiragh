import { Engine } from '../../sim/engine.ts';
import { recordDecisions, type Decision } from '../../lib/inspect.ts';
import type { Selection } from '../../store/useSim.ts';

export const STEP = 1 / 60;

/** Everything the scene parts share, changed in place every frame. */
export type World = {
  engine: Engine;
  decisions: (Decision | null)[];
  hover: Selection | null;
  /** 0 → 1 while the intro plays. */
  intro: number;
  /** How long the same trip takes on the fixed timer, while an ambulance is out. */
  fixedSeconds: number | null;
  still: boolean;
  max: number;
};

export function createWorld(max: number, still: boolean): World {
  const engine = new Engine(7, max);
  const decisions: (Decision | null)[] = [null, null, null, null];
  for (let i = 0; i < 40 / STEP; i++) { // the city opens already busy
    engine.step(STEP);
    recordDecisions(engine, decisions);
  }
  return { engine, decisions, hover: null, intro: still ? 1 : 0, fixedSeconds: null, still, max };
}

export const is = (s: Selection | null, kind: Selection['kind'], id?: number) =>
  !!s && s.kind === kind && (id === undefined || s.id === id);

/** Where to draw a car: cars pulled over move to the centre line (inner lane) or the kerb (outer lane). */
export function drawn(x: number, z: number, angle: number, shift: number) {
  if (!shift) return { x, z };
  const lx = Math.cos(angle), lz = -Math.sin(angle); // the driver's left
  const line = (p: number) => (p < 0 ? -60 : 60);
  const offset = Math.abs(lz) < 0.7 ? (x - line(x)) * lx : (z - line(z)) * lz;
  const way = offset > 6 ? 1 : -1;
  return { x: x + lx * way * shift, z: z + lz * way * shift };
}
