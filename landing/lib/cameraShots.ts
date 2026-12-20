import type { SectionId } from '../store/useSim.ts';

export type Pose = {
  /** Point the camera looks at. */
  x: number; y: number; z: number;
  azimuth: number; elevation: number; radius: number;
  /** How far the city is pushed from the middle of the screen, as a fraction of its size (+ right, + up). */
  shiftX: number; shiftY: number;
};
export type Shot = Pose & { brightness: number; seconds: number };

const SIDE = 0.19;
/** +1 when the text sits on the left (see components/sections), so the city goes right. */
const CITY_SIDE: Record<SectionId, 1 | -1> = {
  hero: 1, problem: -1, detect: 1, decide: 1, control: 1, demo: -1, emergency: 1, impact: -1, features: 1, cta: -1,
};

type Base = [x: number, y: number, z: number, azimuth: number, elevation: number, radius: number, brightness: number];
const SHOTS: Record<SectionId, Base> = {
  hero: [0, 0, 0, 0.7, 0.8, 235, 1],
  problem: [-60, 0, 60, 0.6, 0.55, 120, 0.95],
  detect: [52, 4, 52, 0.8, 0.62, 80, 1],
  decide: [-60, 8, -60, 0.6, 0.85, 125, 1],
  control: [0, 0, 0, 0.78, 0.95, 290, 1],
  demo: [0, 0, 0, 0.7, 0.8, 235, 1],
  // Used only before the ambulance can be chased, and for reduced motion.
  emergency: [-30, 0, -20, 0.6, 0.85, 220, 1],
  impact: [0, 0, 0, 0.78, 1.2, 300, 0.75],
  features: [0, 0, 0, -0.6, 0.8, 300, 0.6],
  cta: [0, 0, 0, 0.5, 0.65, 360, 0.8],
};

export function shotFor(section: SectionId, small: boolean): Shot {
  const [x, y, z, azimuth, elevation, radius, brightness] = SHOTS[section];
  return {
    x, y, z, azimuth, brightness,
    // Narrow screens: further back, a bit higher, and the city in the upper half.
    elevation: small ? Math.max(elevation, 0.7) : elevation,
    radius: radius * (small ? (radius > 200 ? 1.5 : 1.3) : 1),
    shiftX: small ? 0 : CITY_SIDE[section] * SIDE,
    shiftY: small ? 0.19 : 0,
    seconds: section === 'cta' ? 1.6 : 1.4,
  };
}

/** Close behind a vehicle heading in `heading`. */
export function chaseShot(x: number, z: number, heading: number, section: SectionId, small: boolean): Shot {
  const base = shotFor(section, small);
  return {
    ...base,
    x: x + Math.sin(heading) * 10, y: 2, z: z + Math.cos(heading) * 10,
    azimuth: heading + Math.PI, elevation: 0.78, radius: small ? 170 : 140, brightness: 1,
  };
}
