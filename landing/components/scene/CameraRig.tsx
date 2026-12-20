'use client';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import { sample } from '../../sim/world.ts';
import { chaseShot, shotFor, type Pose, type Shot } from '../../lib/cameraShots.ts';
import { useSim } from '../../store/useSim.ts';
import type { World } from './shared.ts';

/** A narrow lens from far away, which looks close to an isometric drawing. */
const LENS = Math.tan((21 * Math.PI) / 180) / Math.tan((7 * Math.PI) / 180);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** b, turned by whole circles until it is the nearest to a. */
const near = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const KEYS = ['x', 'y', 'z', 'elevation', 'radius', 'shiftX', 'shiftY'] as const;
const blend = (from: Pose, to: Pose, k: number): Pose => {
  const out = { ...to, azimuth: mix(from.azimuth, near(from.azimuth, to.azimuth), k) };
  for (const key of KEYS) out[key] = mix(from[key], to[key], k);
  return out;
};

/** Moves the camera between the shots for each section, chases the ambulance, and lets the demo be turned. */
export function CameraRig({ world }: { world: World }) {
  const gl = useThree((s) => s.gl);
  const r = useRef({
    key: '', t: 1, from: null as Pose | null, pose: null as Pose | null,
    chase: null as { x: number; z: number; heading: number } | null,
    drag: { azimuth: 0, elevation: 0, on: false, id: -1, x: 0, y: 0 },
    brightness: -1,
  });

  // Drag to turn the city in the demo. Vertical swipes are left to the page (touch-action: pan-y).
  useEffect(() => {
    const el = gl.domElement;
    const d = r.current.drag;
    el.style.touchAction = 'pan-y';
    const down = (e: PointerEvent) => {
      if (useSim.getState().section !== 'demo' || e.button !== 0) return;
      Object.assign(d, { on: true, id: e.pointerId, x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      if (!d.on || e.pointerId !== d.id) return;
      d.azimuth -= (e.clientX - d.x) * 0.006;
      if (e.pointerType === 'mouse') d.elevation = Math.max(-0.45, Math.min(0.55, d.elevation + (e.clientY - d.y) * 0.004));
      d.x = e.clientX;
      d.y = e.clientY;
    };
    const up = () => { d.on = false; };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [gl]);

  useFrame(({ camera, size, clock }, delta) => {
    const c = r.current;
    const { section, follow } = useSim.getState();
    const small = size.width < 768;
    const dt = Math.min(delta, 0.05);

    const a = world.engine.ambulance;
    // Reduced motion gets a fixed view of the route instead of a chase.
    const chasing = !world.still && !!a && (follow || section === 'emergency');
    let goal: Shot;
    if (chasing) {
      const p = world.engine.vehicle(a.id) ?? sample(a.route, 0);
      // Smoothed so that turns do not jerk the camera.
      const last = c.chase ?? { x: p.x, z: p.z, heading: p.angle };
      const k = 1 - Math.exp(-dt * 5);
      c.chase = { x: mix(last.x, p.x, k), z: mix(last.z, p.z, k), heading: mix(last.heading, near(last.heading, p.angle), k * 0.6) };
      goal = chaseShot(c.chase.x, c.chase.z, c.chase.heading, section, small);
    } else {
      c.chase = null;
      goal = shotFor(section, small);
      if (section === 'hero' && !world.still) goal.azimuth += Math.sin(clock.elapsedTime * 0.04) * 0.3;
    }
    if (section !== 'demo') c.drag.azimuth = c.drag.elevation = 0;
    else if (!chasing) {
      goal.azimuth += c.drag.azimuth;
      goal.elevation = Math.max(0.3, Math.min(1.45, goal.elevation + c.drag.elevation));
    }

    const key = `${section}|${chasing}|${small}`;
    if (!c.pose) {
      // First frame: start high and far away, then glide in.
      c.pose = world.still ? goal : { ...goal, azimuth: goal.azimuth - 0.9, elevation: 1.38, radius: goal.radius * 2.3 };
      c.from = c.pose;
      c.t = world.still ? 1 : 0;
      c.key = key;
    } else if (key !== c.key) {
      c.key = key;
      c.from = c.pose;
      c.t = world.still ? 1 : 0;
    }
    // The intro has its own longer glide.
    if (c.t < 1) c.t = Math.min(1, c.t + (world.intro < 1 ? Math.min(delta, 0.1) / 2.5 : dt / goal.seconds));
    const pose = c.t < 1 ? blend(c.from!, goal, inOut(c.t)) : goal;
    c.pose = pose;

    const far = pose.radius * LENS;
    const flat = Math.cos(pose.elevation) * far;
    camera.position.set(pose.x + Math.sin(pose.azimuth) * flat, pose.y + Math.sin(pose.elevation) * far, pose.z + Math.cos(pose.azimuth) * flat);
    camera.lookAt(pose.x, pose.y, pose.z);
    // A window moved left shows the city further right; moved down, further up.
    (camera as PerspectiveCamera).setViewOffset(size.width, size.height, -size.width * pose.shiftX, size.height * pose.shiftY, size.width, size.height);
    camera.updateMatrixWorld();

    // Fade towards the paper behind text-heavy sections, and draw in at the start.
    const brightness = Math.round(goal.brightness * Math.min(1, world.intro * 2.5) * 100) / 100;
    if (brightness !== c.brightness) {
      gl.domElement.style.transition = world.still || world.intro < 1 ? 'none' : 'opacity 600ms';
      gl.domElement.style.opacity = String(brightness);
      c.brightness = brightness;
    }
  });
  return null;
}
