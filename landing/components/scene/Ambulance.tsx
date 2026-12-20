'use client';
import { useFrame } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sample, type Route } from '../../sim/world.ts';
import { useSim } from '../../store/useSim.ts';
import { drawn, is, type World } from './shared.ts';

const RED = '#e0402f', BLUE = '#3d5ea8';
const PIECE = 4;

/** A flat ribbon along the whole route, in pieces that can be hidden as they are passed. */
function ribbon(route: Route) {
  const points: number[] = [];
  const corner = (s: number, side: number) => {
    const p = sample(route, s);
    points.push(p.x + Math.cos(p.angle) * side, 0.35, p.z - Math.sin(p.angle) * side);
  };
  for (let s = 0; s < route.length; s += PIECE) {
    const t = Math.min(route.length, s + PIECE);
    corner(s, 0.8); corner(s, -0.8); corner(t, 0.8);
    corner(t, 0.8); corner(s, -0.8); corner(t, -0.8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return g;
}

export function AmbulanceView({ world }: { world: World }) {
  const van = useRef<THREE.Group>(null);
  const left = useRef<THREE.MeshBasicMaterial>(null);
  const right = useRef<THREE.MeshBasicMaterial>(null);
  const ripples = useRef<THREE.Group>(null);
  const line = useRef<THREE.Mesh>(null);
  const built = useRef<{ route: Route; aside: number } | null>(null);
  const ring = useMemo(() => new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2), []);

  useFrame(({ clock }, delta) => {
    const { engine, hover } = world;
    const a = engine.ambulance;
    van.current!.visible = line.current!.visible = !!a;
    if (!a) return;
    if (built.current?.route !== a.route) {
      line.current!.geometry.dispose();
      line.current!.geometry = ribbon(a.route);
      built.current = { route: a.route, aside: 0 };
    }
    const v = engine.vehicle(a.id);
    const s = v?.s ?? 0;
    const p = v ?? sample(a.route, 0);
    // Ease away from a car that has pulled over, so the two never overlap.
    const passing = !!v && engine.vehicles.some((o) => o !== v && o.side > 1 && Math.hypot(o.x - v.x, o.z - v.z) < 9);
    built.current!.aside += ((passing ? 0.9 : 0) - built.current!.aside) * Math.min(1, delta * 6);
    // The opposite way to the car it is passing.
    const q = drawn(p.x, p.z, p.angle, built.current!.aside);
    van.current!.position.set(p.x * 2 - q.x, 0, p.z * 2 - q.z);
    van.current!.rotation.y = p.angle;

    const { selected } = useSim.getState();
    const fast = is(hover, 'ambulance') || is(selected, 'ambulance') ? 16 : 8;
    const flash = world.still || Math.sin(clock.elapsedTime * fast) > 0;
    left.current!.color.set(flash ? RED : BLUE);
    right.current!.color.set(flash ? BLUE : RED);
    ripples.current!.children.forEach((child, i) => {
      const phase = world.still ? (i + 1) / 3 : (clock.elapsedTime * 0.8 + i / 2) % 1;
      child.scale.setScalar(3 + phase * 17);
      const material = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      material.opacity = 0.7 * (1 - phase);
      material.color.set(i === (flash ? 0 : 1) ? RED : BLUE);
    });
    line.current!.geometry.setDrawRange(Math.floor(s / PIECE) * 6, Infinity);
  });

  return (
    <group>
      <mesh ref={line} visible={false} frustumCulled={false}>
        <bufferGeometry />
        <meshBasicMaterial color="#ee9a4d" transparent opacity={0.9} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={van} visible={false}>
        <mesh position={[0, 1.7, -0.6]}>
          <boxGeometry args={[2.7, 2.6, 4]} />
          <meshBasicMaterial color="#fbf6e8" />
          <Edges color="#2a1c28" lineWidth={2} />
        </mesh>
        <mesh position={[0, 1.3, 2.2]}>
          <boxGeometry args={[2.7, 1.8, 1.6]} />
          <meshBasicMaterial color="#59627a" />
          <Edges color="#2a1c28" lineWidth={2} />
        </mesh>
        <mesh position={[0, 3.05, -0.6]}>
          <boxGeometry args={[0.5, 0.1, 1.8]} />
          <meshBasicMaterial color={RED} toneMapped={false} />
        </mesh>
        <mesh position={[0, 3.05, -0.6]}>
          <boxGeometry args={[1.8, 0.1, 0.5]} />
          <meshBasicMaterial color={RED} toneMapped={false} />
        </mesh>
        <mesh position={[0.75, 3.35, 1]}>
          <boxGeometry args={[1, 0.6, 0.8]} />
          <meshBasicMaterial ref={left} toneMapped={false} />
        </mesh>
        <mesh position={[-0.75, 3.35, 1]}>
          <boxGeometry args={[1, 0.6, 0.8]} />
          <meshBasicMaterial ref={right} toneMapped={false} />
        </mesh>
        <group ref={ripples} position-y={0.5}>
          {[0, 1].map((i) => (
            <mesh key={i} geometry={ring}>
              <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}
