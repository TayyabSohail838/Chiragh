'use client';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EDGE, JUNCTION } from '../../sim/config.ts';
import { JUNCTIONS } from '../../sim/world.ts';
import { axisName, sides } from '../../lib/inspect.ts';
import { useSim } from '../../store/useSim.ts';
import type { World } from './shared.ts';

/** A ring that spreads from the centre when the controller changes. */
export function Ripple({ world }: { world: World }) {
  const ref = useRef<THREE.Mesh>(null);
  const state = useRef({ mode: useSim.getState().mode, age: 9 });
  const ring = useMemo(() => new THREE.RingGeometry(0.95, 1, 90).rotateX(-Math.PI / 2), []);
  useFrame((_, delta) => {
    const c = state.current;
    const { mode } = useSim.getState();
    if (mode !== c.mode) { c.mode = mode; c.age = 0; }
    c.age += Math.min(delta, 0.05);
    const t = Math.min(1, c.age / 0.9);
    ref.current!.visible = t < 1 && !world.still;
    ref.current!.scale.setScalar(1 + 240 * (1 - (1 - t) ** 2));
    (ref.current!.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - t);
  });
  return (
    <mesh ref={ref} geometry={ring} position-y={0.6} visible={false}>
      <meshBasicMaterial color="#df5a49" transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Pulses running along all four roads, in each direction of travel: the green wave. */
const RUNS = [
  { x: 1, z: 0, line: -JUNCTION }, { x: -1, z: 0, line: JUNCTION },
  { x: 0, z: 1, line: JUNCTION }, { x: 0, z: -1, line: -JUNCTION },
];
const TAIL = 7;

export function GreenWave({ world }: { world: World }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current!;
    mesh.visible = useSim.getState().section === 'control';
    if (!mesh.visible) return;
    const t = world.still ? 1.4 : clock.elapsedTime;
    RUNS.forEach((r, i) => {
      const head = ((t * 75 + i * 90) % (EDGE * 2)) - EDGE;
      for (let k = 0; k < TAIL; k++) {
        const along = head - k * 4.5;
        const size = 1 - k / TAIL;
        o.position.set(r.x ? along * r.x : r.line, 0.7, r.z ? along * r.z : r.line);
        o.scale.set(r.x ? 4 : 2.6 * size, 0.3, r.z ? 4 : 2.6 * size);
        o.updateMatrix();
        mesh.setMatrixAt(i * TAIL + k, o.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, RUNS.length * TAIL]} frustumCulled={false} visible={false}>
      <boxGeometry />
      <meshBasicMaterial color="#2f9e5b" transparent opacity={0.85} toneMapped={false} />
    </instancedMesh>
  );
}

/** "Decide": what the AI counts at one junction, and the green it chose. */
export function DecidePanel({ world }: { world: World }) {
  const section = useSim((s) => s.section);
  const [, tick] = useState(0);
  useEffect(() => {
    if (section !== 'decide') return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [section]);
  if (section !== 'decide') return null;

  const { engine, decisions } = world;
  const j = engine.junctions[0];
  const chosen = decisions[0];
  return (
    <Html position={[JUNCTIONS[0].x, 24, JUNCTIONS[0].z]} center zIndexRange={[0, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ width: 190, padding: '10px 14px', borderRadius: 6, background: '#f1e9d2', border: '2px solid #2a1c28', boxShadow: '5px 5px 0 #2a1c28', color: '#2a1c28', font: '500 12px var(--f-mono), monospace' }}>
        <div style={{ color: '#a8362a', letterSpacing: '0.12em', marginBottom: 6 }}>JUNCTION J1</div>
        {sides(engine, 0).map((s) => (
          <div key={s.label} style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>{s.label}</span>
            <span>{s.value} car{s.value === 1 ? '' : 's'}</span>
          </div>
        ))}
        <div style={{ marginTop: 6, color: j.light === 'green' ? '#1f6b3d' : j.light === 'amber' ? '#8a5a0c' : '#a8362a' }}>
          {j.light === 'red'
            ? 'All red'
            : `${axisName(j.axis)} ${j.light}${j.light === 'green' && chosen ? ` · ${Math.round(chosen.granted)}s` : ''}`}
        </div>
      </div>
    </Html>
  );
}
