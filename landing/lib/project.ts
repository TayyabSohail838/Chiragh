import { Vector3, type Camera } from 'three';

const v = new Vector3();
export type ScreenPoint = { x: number; y: number; visible: boolean };

/** World position to CSS pixels inside a canvas of the given size. */
export function project(x: number, y: number, z: number, camera: Camera, width: number, height: number, out: ScreenPoint) {
  v.set(x, y, z).project(camera);
  out.x = ((v.x + 1) / 2) * width;
  out.y = ((1 - v.y) / 2) * height;
  out.visible = v.z < 1 && out.x >= 0 && out.x <= width && out.y >= 0 && out.y <= height;
  return out;
}
