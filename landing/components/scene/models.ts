import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The illustration's colours: warm paper, muted paint, dark ink. */
export const INK = '#2a1c28', PAPER = '#d9d3c2', CREAM = '#f1e9d2', CORAL = '#df5a49', ORANGE = '#ee9a4d';
export const MUSTARD = '#d3ab5b', SAGE = '#9db0a4', NAVY = '#59627a', ROAD = '#c5beab', LINE = '#f8f3e4';
export const SHADOW = '#4a3b45';
export const PAINTS = [CORAL, CREAM, ORANGE, SAGE, NAVY, CREAM, MUSTARD, CORAL];

/** [width, height, length, x, y, z, colour] */
export type Part = [number, number, number, number, number, number, string?];

/** Flat shading painted into the vertices: tops light, sides darker, ends darkest. */
const SHADE = [0.84, 0.84, 1, 0.6, 0.68, 0.68]; // +x, -x, +y, -y, +z, -z

function box([w, h, l, x, y, z, colour = '#ffffff']: Part, grow = 0) {
  const g = new THREE.BoxGeometry(w + grow, h + grow, l + grow).translate(x, y, z);
  const c = new THREE.Color(colour);
  const out = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) c.clone().multiplyScalar(SHADE[Math.floor(i / 4)]).toArray(out, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

/** A drawing made of boxes: the filled shape, and a slightly larger shell that shows as an ink outline. */
export function model(parts: Part[], line = 0.34) {
  return {
    fill: mergeGeometries(parts.map((p) => box(p)))!,
    ink: mergeGeometries(parts.map((p) => box(p, line)))!,
  };
}

/** White parts take the paint colour of each car; ink parts stay dark. */
const wheels: Part[] = [[3.1, 0.9, 0.9, 0, 0.5, 1.55, INK], [3.1, 0.9, 0.9, 0, 0.5, -1.55, INK]];
export const CARS = [
  // Saloon
  model([...wheels, [2.8, 0.9, 5, 0, 1.05, 0], [2.4, 0.8, 2.3, 0, 1.9, -0.35], [2.5, 0.5, 1.7, 0, 1.85, -0.35, INK]]),
  // Hatchback
  model([...wheels, [2.8, 0.9, 4.4, 0, 1.05, 0], [2.5, 1.1, 2.8, 0, 2.05, -0.7], [2.62, 0.55, 2.2, 0, 2.05, -0.55, INK]]),
  // Pickup
  model([...wheels, [2.8, 0.9, 5.2, 0, 1.05, 0], [2.5, 1.2, 1.7, 0, 2.1, 0.55], [2.62, 0.6, 1.1, 0, 2.2, 0.65, INK], [2.2, 0.15, 2.2, 0, 1.58, -1.35, INK]]),
  // Van
  model([...wheels, [2.9, 2.1, 4.9, 0, 1.75, 0], [3.02, 0.65, 1.1, 0, 2.15, 1.45, INK]]),
];

export const PERSON = model([[0.5, 1.1, 0.5, 0, 0.55, 0, INK], [1.1, 1.5, 0.7, 0, 1.85, 0], [0.8, 0.8, 0.8, 0, 3.05, 0, CREAM]], 0.22);
