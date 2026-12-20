'use client';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EDGE, HALF_ROAD, JUNCTION, STOP_AT } from '../../sim/config.ts';
import { CENTER, ROADS, roadStats } from '../../lib/inspect.ts';
import { useSim } from '../../store/useSim.ts';
import { is, type World } from './shared.ts';
import { CARS, CORAL, CREAM, INK, LINE, MUSTARD, NAVY, ORANGE, PAINTS, PAPER, PERSON, ROAD, SAGE, SHADOW, model, type Part } from './models.ts';

type Flat = { x: number; z: number; w: number; d: number };
type Block = Flat & { h: number; colour: string };
type Spot = { x: number; z: number; angle: number; colour: string; kind: number };
/** Beside the road where the ambulance starts. */
export const HOSPITAL = { x: -150, z: -84 };

/** Many flat rectangles drawn in one call. */
function Flats({ items, y, color }: { items: Flat[]; y: number; color: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    items.forEach((f, i) => {
      o.position.set(f.x, y, f.z);
      o.scale.set(f.w, 0.1, f.d);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [items, y]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]}>
      <boxGeometry />
      <meshBasicMaterial color={color} />
    </instancedMesh>
  );
}

/** Parked cars or people: one drawing repeated, each copy in its own colour. */
function Copies({ shape, spots }: { shape: (typeof CARS)[number]; spots: Spot[] }) {
  const fill = useRef<THREE.InstancedMesh>(null);
  const ink = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const colour = new THREE.Color();
    spots.forEach((s, i) => {
      o.position.set(s.x, 0, s.z);
      o.rotation.y = s.angle;
      o.updateMatrix();
      fill.current!.setMatrixAt(i, o.matrix);
      ink.current!.setMatrixAt(i, o.matrix);
      fill.current!.setColorAt(i, colour.set(s.colour));
    });
    for (const m of [fill, ink]) {
      m.current!.instanceMatrix.needsUpdate = true;
      m.current!.computeBoundingSphere();
    }
  }, [spots]);
  return (
    <>
      <instancedMesh ref={ink} args={[shape.ink, undefined, spots.length]}>
        <meshBasicMaterial color={INK} side={THREE.BackSide} />
      </instancedMesh>
      <instancedMesh ref={fill} args={[shape.fill, undefined, spots.length]}>
        <meshBasicMaterial vertexColors />
      </instancedMesh>
    </>
  );
}

function roadShapes() {
  const roads: Flat[] = [], edges: Flat[] = [], marks: Flat[] = [];
  const lines = [-JUNCTION, JUNCTION];
  const long = EDGE * 2;
  for (const c of lines) {
    roads.push({ x: c, z: 0, w: HALF_ROAD * 2, d: long }, { x: 0, z: c, w: long, d: HALF_ROAD * 2 });
    // Kerb lines, broken where the other road crosses.
    const parts = [[-EDGE, -JUNCTION - HALF_ROAD], [-JUNCTION + HALF_ROAD, JUNCTION - HALF_ROAD], [JUNCTION + HALF_ROAD, EDGE]];
    for (const [a, b] of parts) {
      for (const side of [-HALF_ROAD, HALF_ROAD]) {
        edges.push({ x: c + side, z: (a + b) / 2, w: 0.5, d: b - a }, { x: (a + b) / 2, z: c + side, w: b - a, d: 0.5 });
      }
    }
    for (let t = -EDGE; t < EDGE; t += 6) {
      if (lines.some((l) => Math.abs(t - l) < STOP_AT + 4)) continue;
      for (const off of [-6, 0, 6]) marks.push({ x: c + off, z: t, w: 0.45, d: 3.2 }, { x: t, z: c + off, w: 3.2, d: 0.45 });
    }
  }
  // Zebra crossings on all four sides of every junction.
  for (const x of lines) for (const z of lines) for (const side of [-1, 1]) {
    for (let k = -10; k <= 10; k += 2.5) {
      marks.push({ x: x + k, z: z + side * 14, w: 1.2, d: 3 }, { x: x + side * 14, z: z + k, w: 3, d: 1.2 });
    }
  }
  return { roads, edges, marks };
}

const clear = (b: Flat, x: number, z: number, r: number) => Math.abs(b.x - x) > r + b.w / 2 || Math.abs(b.z - z) > r + b.d / 2;

/** The blocks between the roads: some are buildings, some are parking lots. */
function blocks() {
  let seed = 42;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pickFrom = (list: string[]) => list[Math.floor(rand() * list.length)];
  const houses: Block[] = [], bays: Flat[] = [], shadows: Flat[] = [];
  const parked: Spot[] = [], people: Spot[] = [];
  const spans = [[-150, -80], [-40, 40], [80, 150]];
  for (const [x0, x1] of spans) for (const [z0, z1] of spans) {
    for (let x = x0 + 9; x < x1 - 6; x += 22) for (let z = z0 + 9; z < z1 - 6; z += 22) {
      const cell = { x, z, w: 18, d: 18 };
      if (!clear(cell, CENTER.x, CENTER.z, 10) || !clear(cell, HOSPITAL.x, HOSPITAL.z, 9)) continue;
      if (rand() < 0.5) {
        // A parking lot: two rows of slanting cars with white bay lines.
        for (const row of [-5, 5]) {
          for (let k = -6; k <= 6; k += 4) {
            if (rand() < 0.8) parked.push({ x: x + k, z: z + row, angle: 0.35 * Math.sign(row), colour: pickFrom(PAINTS), kind: Math.floor(rand() * CARS.length) });
          }
          for (let k = -8; k <= 8; k += 4) bays.push({ x: x + k, z: z + row, w: 0.35, d: 7 });
        }
        if (rand() < 0.7) people.push({ x: x + rand() * 12 - 6, z: z + rand() * 2 - 1, angle: rand() * 6, colour: rand() < 0.6 ? CORAL : SAGE, kind: 0 });
      } else {
        const b = { x, z, w: 10 + rand() * 6, d: 10 + rand() * 6, h: 4 + rand() * (z > 70 ? 4 : 12), colour: pickFrom([CREAM, CREAM, SAGE, MUSTARD, CORAL, ORANGE]) };
        houses.push(b);
        // A hard shadow, thrown the same way everywhere.
        shadows.push({ x: b.x + b.h * 0.3, z: b.z + b.h * 0.3, w: b.w, d: b.d });
      }
    }
  }
  return { houses, bays, shadows, parked, people };
}

/** Buildings as two merged drawings: fills and outlines. */
function buildingModel(list: Block[]) {
  return model(list.flatMap((b): Part[] => [
    [b.w, b.h, b.d, b.x, b.h / 2, b.z, b.colour],
    [b.w * 0.35, 1.2, b.d * 0.3, b.x - b.w * 0.15, b.h + 0.6, b.z - b.d * 0.15, CREAM],
  ]), 0.7);
}

export function City({ world }: { world: World }) {
  const { roads, edges, marks } = useMemo(roadShapes, []);
  const { houses, bays, shadows, parked, people } = useMemo(blocks, []);
  const buildings = useMemo(() => buildingModel(houses), [houses]);
  const center = useMemo(() => buildingModel([{ ...CENTER, colour: NAVY }]), []);
  const hospital = useMemo(() => buildingModel([{ x: 0, z: 0, w: 12, d: 12, h: 14, colour: CREAM }]), []);
  const tall = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.Group>(null);
  const edge = useRef<THREE.MeshBasicMaterial>(null);
  const tint = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    // Buildings rise during the second half of the intro.
    const rise = Math.max(0, (world.intro - 0.3) / 0.7);
    tall.current!.scale.y = Math.max(0.001, 1 - (1 - rise) ** 3);
    beacon.current!.rotation.y = world.still ? 0.6 : clock.elapsedTime * 1.6;
    const { selected } = useSim.getState();
    edge.current!.color.set(is(world.hover, 'center') || is(selected, 'center') ? CORAL : INK);

    const picked = world.hover?.kind === 'road' ? world.hover : selected?.kind === 'road' ? selected : null;
    tint.current!.visible = !!picked;
    if (picked) {
      const r = ROADS[picked.id];
      const { density } = roadStats(world.engine, picked.id);
      tint.current!.position.set(r.x, 0.2, r.z);
      tint.current!.scale.set(r.w, 0.05, r.d);
      (tint.current!.material as THREE.MeshBasicMaterial).color.set(density > 0.45 ? CORAL : density > 0.2 ? ORANGE : SAGE);
    }
  });

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.2}>
        <planeGeometry args={[2400, 2400]} />
        <meshBasicMaterial color={PAPER} />
      </mesh>
      <Flats items={roads} y={0} color={ROAD} />
      <Flats items={edges} y={0.12} color={INK} />
      <Flats items={marks} y={0.1} color={LINE} />
      <Flats items={bays} y={0.05} color={LINE} />
      <Flats items={shadows} y={0.03} color={SHADOW} />
      <mesh ref={tint} visible={false}>
        <boxGeometry />
        <meshBasicMaterial transparent opacity={0.4} depthWrite={false} />
      </mesh>
      {CARS.map((shape, kind) => <Copies key={kind} shape={shape} spots={parked.filter((p) => p.kind === kind)} />)}
      <Copies shape={PERSON} spots={people} />
      <group ref={tall}>
        <mesh geometry={buildings.ink}>
          <meshBasicMaterial color={INK} side={THREE.BackSide} />
        </mesh>
        <mesh geometry={buildings.fill}>
          <meshBasicMaterial vertexColors />
        </mesh>
        {/* The Control Center */}
        <mesh geometry={center.ink}>
          <meshBasicMaterial ref={edge} color={INK} side={THREE.BackSide} />
        </mesh>
        <mesh geometry={center.fill}>
          <meshBasicMaterial vertexColors />
        </mesh>
        <group ref={beacon} position={[CENTER.x, CENTER.h + 3, CENTER.z]}>
          <mesh>
            <sphereGeometry args={[1.8, 12, 12]} />
            <meshBasicMaterial color={CORAL} />
          </mesh>
          <mesh position-x={7}>
            <boxGeometry args={[12, 0.4, 0.8]} />
            <meshBasicMaterial color={INK} />
          </mesh>
        </group>
        {/* Hospital marker: where the ambulance starts */}
        <group position={[HOSPITAL.x, 0, HOSPITAL.z]}>
          <mesh geometry={hospital.ink}>
            <meshBasicMaterial color={INK} side={THREE.BackSide} />
          </mesh>
          <mesh geometry={hospital.fill}>
            <meshBasicMaterial vertexColors />
          </mesh>
          <mesh position-y={20}>
            <boxGeometry args={[2.4, 8, 1]} />
            <meshBasicMaterial color={CORAL} />
          </mesh>
          <mesh position-y={20}>
            <boxGeometry args={[8, 2.4, 1]} />
            <meshBasicMaterial color={CORAL} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
