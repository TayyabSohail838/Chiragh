'use client';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useSim } from '../../store/useSim.ts';
import { drawn, is, type World } from './shared.ts';
import { CARS, CORAL, INK, PAINTS, SHADOW } from './models.ts';

/** All cars with their shadows, outlines and detection rings, each shape drawn in one call. */
export function Traffic({ world }: { world: World }) {
  const { max } = world;
  const fills = useRef<(THREE.InstancedMesh | null)[]>([]);
  const inks = useRef<(THREE.InstancedMesh | null)[]>([]);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const ring = useMemo(() => new THREE.RingGeometry(3.4, 4, 28).rotateX(-Math.PI / 2), []);

  useFrame(({ clock }) => {
    const { engine, hover } = world;
    const { selected, vision, section } = useSim.getState();
    const all = vision || section === 'detect' || section === 'problem';
    const time = clock.elapsedTime;
    // Cars appear at the end of the intro.
    const grow = Math.min(1, Math.max(0, (world.intro - 0.7) / 0.3));
    const counts = CARS.map(() => 0);
    let total = 0, seen = 0;
    const place = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, angle: number, sx: number, sy = sx, sz = sx) => {
      o.position.set(x, y, z);
      o.rotation.set(0, angle, 0);
      o.scale.set(sx, sy, sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    };
    for (const v of engine.vehicles) {
      if (v.ambulance) continue;
      const p = drawn(v.x, v.z, v.angle, Math.min(v.side * 0.65, 1.7));
      const lit = is(hover, 'car', v.id) || is(selected, 'car', v.id);
      const kind = v.id % CARS.length;
      const n = counts[kind]++;
      const size = grow * (lit ? 1.25 : 1);
      place(fills.current[kind]!, n, p.x, 0, p.z, v.angle, size);
      place(inks.current[kind]!, n, p.x, 0, p.z, v.angle, size);
      fills.current[kind]!.setColorAt(n, colour.set(PAINTS[(v.id * 5) % PAINTS.length]));
      place(shadows.current!, total++, p.x + 0.9, 0.2, p.z + 0.9, v.angle, 3 * grow, 0.1, 4.9 * grow);
      // A red ring marks each car the sensors pick out: standing still, or all of them with AI vision.
      if (lit || v.speed < 1.5 || (all && v.route.stops[v.next])) {
        const pulse = 1 + (lit ? 0.14 : 0.06) * Math.sin(time * (lit ? 9 : 3) + v.id);
        place(rings.current!, seen++, p.x, 0.4, p.z, 0, grow * pulse);
      }
    }
    CARS.forEach((_, kind) => {
      for (const m of [fills.current[kind]!, inks.current[kind]!]) {
        m.count = counts[kind];
        m.instanceMatrix.needsUpdate = true;
      }
      const tint = fills.current[kind]!.instanceColor;
      if (tint) tint.needsUpdate = true;
    });
    shadows.current!.count = total;
    shadows.current!.instanceMatrix.needsUpdate = true;
    rings.current!.count = seen;
    rings.current!.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={shadows} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry />
        <meshBasicMaterial color={SHADOW} />
      </instancedMesh>
      {CARS.map((shape, kind) => (
        <group key={kind}>
          <instancedMesh ref={(m) => { inks.current[kind] = m; }} args={[shape.ink, undefined, max]} frustumCulled={false}>
            <meshBasicMaterial color={INK} side={THREE.BackSide} />
          </instancedMesh>
          <instancedMesh ref={(m) => { fills.current[kind] = m; }} args={[shape.fill, undefined, max]} frustumCulled={false}>
            <meshBasicMaterial vertexColors />
          </instancedMesh>
        </group>
      ))}
      <instancedMesh ref={rings} args={[ring, undefined, max]} frustumCulled={false}>
        <meshBasicMaterial color={CORAL} />
      </instancedMesh>
    </group>
  );
}
