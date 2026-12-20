'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EDGE, HALF_ROAD, JUNCTION, STOP_AT } from '../../sim/config.ts';

const CYAN = '#00E5FF';
type Flat = { x: number; z: number; w: number; d: number };

/** Many flat rectangles drawn in one call. */
function Flats({ items, y, color, opacity = 1 }: { items: Flat[]; y: number; color: string; opacity?: number }) {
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
      <meshBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} toneMapped={false} />
    </instancedMesh>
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
        edges.push({ x: c + side, z: (a + b) / 2, w: 0.35, d: b - a }, { x: (a + b) / 2, z: c + side, w: b - a, d: 0.35 });
      }
    }
    for (let t = -EDGE; t < EDGE; t += 6) {
      if (lines.some((l) => Math.abs(t - l) < STOP_AT + 4)) continue;
      for (const off of [-6, 0, 6]) marks.push({ x: c + off, z: t, w: 0.22, d: 3 }, { x: t, z: c + off, w: 3, d: 0.22 });
    }
  }
  // Zebra crossings on all four sides of every junction.
  for (const x of lines) for (const z of lines) for (const side of [-1, 1]) {
    for (let k = -10; k <= 10; k += 2.5) {
      marks.push({ x: x + k, z: z + side * 14, w: 1, d: 3 }, { x: x + side * 14, z: z + k, w: 3, d: 1 });
    }
  }
  return { roads, edges, marks };
}

function blocks() {
  let seed = 42;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list: { x: number; z: number; w: number; d: number; h: number }[] = [];
  const spans = [[-150, -80], [-40, 40], [80, 150]];
  for (const [x0, x1] of spans) for (const [z0, z1] of spans) {
    for (let x = x0 + 9; x < x1 - 6; x += 22) for (let z = z0 + 9; z < z1 - 6; z += 22) {
      if (rand() < 0.3) continue;
      // Keep the blocks near the camera low so they do not hide the junctions.
      list.push({ x, z, w: 9 + rand() * 7, d: 9 + rand() * 7, h: (z > 70 ? 3 : 7) + rand() * (z > 70 ? 5 : 18) });
    }
  }
  return list;
}

export function City() {
  const { roads, edges, marks } = useMemo(roadShapes, []);
  const buildings = useMemo(blocks, []);
  const wire = useMemo(() => {
    const out: number[] = [];
    for (const b of buildings) {
      const box = new THREE.BoxGeometry(b.w, b.h, b.d);
      const e = new THREE.EdgesGeometry(box).translate(b.x, b.h / 2, b.z);
      for (const v of e.attributes.position.array) out.push(v);
      box.dispose();
      e.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    return g;
  }, [buildings]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.2}>
        <planeGeometry args={[900, 900]} />
        <meshBasicMaterial color="#030B1A" />
      </mesh>
      <gridHelper args={[900, 90, '#0b3550', '#08263c']} position-y={-0.1} />
      <Flats items={roads} y={0} color="#0A1A2F" />
      <Flats items={edges} y={0.12} color={CYAN} />
      <Flats items={marks} y={0.1} color="#3d8fa8" opacity={0.7} />
      {buildings.map((b, i) => (
        <mesh key={i} position={[b.x, b.h / 2, b.z]}>
          <boxGeometry args={[b.w, b.h, b.d]} />
          <meshBasicMaterial color="#2F7BFF" transparent opacity={0.09} depthWrite={false} />
        </mesh>
      ))}
      <lineSegments geometry={wire}>
        <lineBasicMaterial color="#1391b5" transparent opacity={0.65} />
      </lineSegments>
    </group>
  );
}
