'use client';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Box3, Plane, Raycaster, Vector2, Vector3, type Camera } from 'three';
import { buildCard, CENTER, HEADS, HEAD_Y, roadAt, ROADS, SENSORS, SENSOR_Y } from '../../lib/inspect.ts';
import { project, type ScreenPoint } from '../../lib/project.ts';
import { anchor } from '../../lib/anchor.ts';
import { useSim, type Selection } from '../../store/useSim.ts';
import { drawn, type World } from './shared.ts';

const ray = new Raycaster();
const ndc = new Vector2();
const hit = new Vector3();
const ground = new Plane(new Vector3(0, 1, 0), 0);
const centerBox = new Box3(new Vector3(-CENTER.w / 2, 0, -CENTER.d / 2), new Vector3(CENTER.w / 2, CENTER.h + 4, CENTER.d / 2));
const screen: ScreenPoint = { x: 0, y: 0, visible: false };

const aimAt = (px: number, py: number, camera: Camera, width: number, height: number) => {
  ndc.set((px / width) * 2 - 1, 1 - (py / height) * 2);
  ray.setFromCamera(ndc, camera);
};

/** What is under the pointer. Small moving things are picked by distance on screen, which is forgiving. */
function pick(world: World, px: number, py: number, camera: Camera, width: number, height: number, slack: number): Selection | null {
  const best: { found: Selection | null; score: number } = { found: null, score: 1 };
  const offer = (kind: Selection['kind'], id: number, x: number, y: number, z: number, radius: number) => {
    project(x, y, z, camera, width, height, screen);
    if (!screen.visible) return;
    const score = Math.hypot(screen.x - px, screen.y - py) / (radius * slack);
    if (score < best.score) { best.score = score; best.found = { kind, id }; }
  };
  for (const v of world.engine.vehicles) {
    if (v.ambulance) offer('ambulance', v.id, v.x, 2, v.z, 30);
    else {
      const p = drawn(v.x, v.z, v.angle, Math.min(v.side * 0.65, 1.7));
      offer('car', v.id, p.x, 1.5, p.z, 16);
    }
  }
  HEADS.forEach((h, i) => offer('signal', i, h.x, HEAD_Y, h.z, 16));
  SENSORS.forEach((s, i) => offer('sensor', i, s.x, SENSOR_Y, s.z, 15));
  if (best.found) return best.found;

  aimAt(px, py, camera, width, height);
  if (ray.ray.intersectsBox(centerBox)) return { kind: 'center', id: 0 };
  if (!ray.ray.intersectPlane(ground, hit)) return null;
  const road = roadAt(hit.x, hit.z);
  return road < 0 ? null : { kind: 'road', id: road };
}

/** Hover, click and the holo card for the selected object. */
export function Picker({ world }: { world: World }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const r = useRef({
    pointer: null as { x: number; y: number } | null,
    hoverAge: 0, cardAge: 0, card: '', scroll: 0,
    /** Where a road was clicked, so its card points there. */
    road: new Vector3(), roadId: -1,
  });

  useEffect(() => {
    const el = gl.domElement;
    const city = el.closest('.city');
    const c = r.current;
    let down: { x: number; y: number } | null = null;
    const at = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top, width: box.width, height: box.height };
    };
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') c.pointer = at(e); };
    const leave = () => { c.pointer = null; world.hover = null; city?.classList.remove('targeting'); };
    const press = (e: PointerEvent) => { if (e.button === 0) down = at(e); };
    const release = (e: PointerEvent) => {
      const from = down;
      down = null;
      const p = at(e);
      if (!from || Math.hypot(p.x - from.x, p.y - from.y) > 8) return; // that was a drag
      const found = pick(world, p.x, p.y, camera, p.width, p.height, e.pointerType === 'mouse' ? 1 : 1.7);
      if (found?.kind === 'road') {
        aimAt(p.x, p.y, camera, p.width, p.height);
        if (ray.ray.intersectPlane(ground, c.road)) c.roadId = found.id;
      }
      useSim.getState().select(found);
    };
    const cancel = () => { down = null; };
    const scroll = () => {
      const s = useSim.getState();
      if (s.selected && Math.abs(window.scrollY - c.scroll) > 24) s.select(null);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') useSim.getState().select(null); };
    const unsubscribe = useSim.subscribe((s, before) => {
      if (s.selected !== before.selected) { c.scroll = window.scrollY; c.card = ''; c.cardAge = 1; }
    });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', press);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', cancel);
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('keydown', key);
    return () => {
      unsubscribe();
      leave();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerdown', press);
      el.removeEventListener('pointerup', release);
      el.removeEventListener('pointercancel', cancel);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('keydown', key);
    };
  }, [gl, camera, world]);

  useFrame(({ size }, delta) => {
    const c = r.current;
    const { engine } = world;
    // Cars move under a still pointer, so look again several times a second.
    c.hoverAge += delta;
    if (c.pointer && c.hoverAge > 0.08) {
      c.hoverAge = 0;
      world.hover = pick(world, c.pointer.x, c.pointer.y, camera, size.width, size.height, 1);
      gl.domElement.closest('.city')?.classList.toggle('targeting', !!world.hover);
    }

    const s = useSim.getState();
    const selected = s.selected;
    anchor.visible = false;
    if (!selected) return;

    c.cardAge += delta;
    if (c.cardAge >= 0.25) {
      c.cardAge = 0;
      const card = buildCard(engine, selected, { decisions: world.decisions, fixedSeconds: world.fixedSeconds });
      if (!card) { s.select(null); return; }
      const text = JSON.stringify(card);
      if (text !== c.card) { c.card = text; s.setCard(card); }
    }

    let x = 0, y = 0, z = 0;
    if (selected.kind === 'car' || selected.kind === 'ambulance') {
      const v = engine.vehicle(selected.kind === 'car' ? selected.id : (engine.ambulance?.id ?? -1));
      if (!v) return;
      const p = drawn(v.x, v.z, v.angle, v.ambulance ? 0 : Math.min(v.side * 0.65, 1.7));
      x = p.x; y = 2; z = p.z;
    } else if (selected.kind === 'signal') {
      ({ x, z } = HEADS[selected.id]); y = HEAD_Y;
    } else if (selected.kind === 'sensor') {
      ({ x, z } = SENSORS[selected.id]); y = SENSOR_Y;
    } else if (selected.kind === 'center') {
      y = CENTER.h;
    } else if (c.roadId === selected.id) {
      ({ x, z } = c.road);
    } else {
      ({ x, z } = ROADS[selected.id]);
    }
    project(x, y, z, camera, size.width, size.height, screen);
    const box = gl.domElement.getBoundingClientRect();
    anchor.x = screen.x + box.left;
    anchor.y = screen.y + box.top;
    anchor.visible = screen.visible;
  });
  return null;
}
