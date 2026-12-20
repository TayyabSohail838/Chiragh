'use client';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Engine } from '../../sim/engine.ts';
import { DIRS, JUNCTIONS } from '../../sim/world.ts';
import { useSim } from '../../store/useSim.ts';

const LIGHT = { green: '#22FF88', amber: '#FFB020', red: '#FF3B4E' } as const;
const STEP = 1 / 60;

/** One signal head for each direction of travel at each junction, on the driver's left. */
const HEADS = JUNCTIONS.flatMap((c, junction) =>
  DIRS.map((d, dir) => ({ junction, dir, x: c.x - d.x * 14 + d.z * 14.5, z: c.z - d.z * 14 - d.x * 14.5 })),
);

export function Traffic({ max }: { max: number }) {
  const engine = useMemo(() => {
    const e = new Engine(7, max);
    for (let i = 0; i < 40 / STEP; i++) e.step(STEP); // the city opens already busy
    return e;
  }, [max]);
  const body = useRef<THREE.InstancedMesh>(null);
  const tail = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const clock = useRef({ carry: 0, report: 0 });
  const obj = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const mode = useSim((s) => s.mode);
  const ring = useMemo(() => new THREE.RingGeometry(2.9, 3.6, 24).rotateX(-Math.PI / 2), []);

  useEffect(() => {
    if (engine.mode !== mode) engine.setMode(mode);
  }, [engine, mode]);

  useFrame(({ clock: time }, delta) => {
    const c = clock.current;
    const { paused, report } = useSim.getState();
    if (!paused) {
      c.carry += Math.min(delta, 0.1);
      while (c.carry >= STEP) { engine.step(STEP); c.carry -= STEP; }
    }
    c.report += delta;
    if (c.report > 0.25) { c.report = 0; report(engine.mode, engine.stats()); }

    const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, angle: number, scale = 1) => {
      obj.position.set(x, y, z);
      obj.rotation.set(0, angle, 0);
      obj.scale.setScalar(scale);
      obj.updateMatrix();
      mesh.setMatrixAt(i, obj.matrix);
    };
    let waiting = 0;
    engine.vehicles.forEach((v, i) => {
      put(body.current!, i, v.x, 1, v.z, v.angle);
      put(tail.current!, i, v.x - Math.sin(v.angle) * 2.25, 1.2, v.z - Math.cos(v.angle) * 2.25, v.angle);
      // A red ring marks each car the camera sees standing still.
      if (v.speed < 1.5) put(rings.current!, waiting++, v.x, 0.4, v.z, 0, 1 + 0.08 * Math.sin(time.elapsedTime * 3 + v.id));
    });
    body.current!.count = tail.current!.count = engine.vehicles.length;
    rings.current!.count = waiting;

    HEADS.forEach((h, i) => {
      put(lamps.current!, i, h.x, 7, h.z, 0);
      lamps.current!.setColorAt(i, colour.set(LIGHT[engine.light(h.junction, h.dir)]));
    });
    for (const m of [body, tail, rings, lamps]) m.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceColor!.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={body} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry args={[2.4, 1.6, 4.4]} />
        <meshBasicMaterial color="#8ff4ff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={tail} args={[undefined, undefined, max]} frustumCulled={false}>
        <boxGeometry args={[2.2, 0.5, 0.3]} />
        <meshBasicMaterial color="#FF3B4E" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={rings} args={[ring, undefined, max]} frustumCulled={false}>
        <meshBasicMaterial color="#FF3B4E" transparent opacity={0.85} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, undefined, HEADS.length]} frustumCulled={false}>
        <sphereGeometry args={[1.1, 12, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {HEADS.map((h, i) => (
        <mesh key={i} position={[h.x, 3, h.z]}>
          <boxGeometry args={[0.35, 6, 0.35]} />
          <meshBasicMaterial color="#1b4a63" />
        </mesh>
      ))}
    </group>
  );
}
