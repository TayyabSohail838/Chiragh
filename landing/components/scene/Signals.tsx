'use client';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { DIRS } from '../../sim/world.ts';
import { HEADS, HEAD_Y, SENSORS, SENSOR_Y } from '../../lib/inspect.ts';
import { useSim } from '../../store/useSim.ts';
import { is, type World } from './shared.ts';

const LAMPS = ['red', 'amber', 'green'] as const;
const ON = { green: '#2f9e5b', amber: '#f0a030', red: '#e0402f' } as const;
const OFF = { green: '#5d5560', amber: '#5d5560', red: '#5d5560' } as const;
/** Number of car id labels that can show at once. */
const LABELS = 40;

/** Where each sensor looks: the middle of the lanes leading up to its stop line. */
const AIM = SENSORS.map((s) => {
  const d = DIRS[s.dir];
  return new THREE.Vector3(s.x - d.x * 22 - d.z * 8.5, 0, s.z - d.z * 22 + d.x * 8.5);
});

function makeLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true, fog: false }));
  sprite.scale.set(7, 2.6, 1);
  sprite.visible = false;
  return { sprite, canvas, texture, id: -1 };
}

function writeLabel(label: ReturnType<typeof makeLabel>, id: number) {
  label.id = id;
  const g = label.canvas.getContext('2d')!;
  g.clearRect(0, 0, 128, 48);
  g.fillStyle = '#2a1c28';
  g.fillRect(12, 6, 104, 36);
  g.font = '600 30px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f1e9d2';
  g.fillText(`#${String(id % 1000).padStart(3, '0')}`, 64, 25);
  label.texture.needsUpdate = true;
}

/** Signal poles with three-light heads, sensor cameras with their cones, and car ids for AI vision. */
export function Signals({ world }: { world: World }) {
  const lamps = useRef<THREE.InstancedMesh>(null);
  const cameras = useRef<THREE.InstancedMesh>(null);
  const cones = useRef<THREE.InstancedMesh>(null);
  const poles = useRef<THREE.InstancedMesh>(null);
  const boxes = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const colour = useMemo(() => new THREE.Color(), []);
  const down = useMemo(() => new THREE.Vector3(0, -1, 0), []);
  const aim = useMemo(() => new THREE.Vector3(), []);
  // Apex at the origin, opening downwards, one unit long.
  const cone = useMemo(() => new THREE.ConeGeometry(0.28, 1, 20, 1, true).translate(0, -0.5, 0), []);
  const labels = useMemo(() => Array.from({ length: LABELS }, makeLabel), []);

  useLayoutEffect(() => {
    const t = new THREE.Object3D();
    const place = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, angle: number, height = 1) => {
      t.position.set(x, y, z);
      t.rotation.set(0, angle, 0);
      t.scale.set(1, height, 1);
      t.updateMatrix();
      mesh.setMatrixAt(i, t.matrix);
    };
    HEADS.forEach((h, i) => {
      place(poles.current!, i, h.x, 3.5, h.z, 0, 7);
      place(boxes.current!, i, h.x, HEAD_Y, h.z, Math.atan2(DIRS[h.dir].x, DIRS[h.dir].z));
    });
    SENSORS.forEach((s, i) => {
      place(poles.current!, HEADS.length + i, s.x, SENSOR_Y / 2, s.z, 0, SENSOR_Y);
      place(cameras.current!, i, s.x, SENSOR_Y, s.z, Math.atan2(-DIRS[s.dir].x, -DIRS[s.dir].z));
    });
    for (const m of [poles, boxes, cameras]) m.current!.instanceMatrix.needsUpdate = true;
  }, []);

  useFrame(() => {
    const { engine, hover } = world;
    const { selected, vision, section } = useSim.getState();
    const all = vision || section === 'detect';

    HEADS.forEach((h, i) => {
      const state = engine.light(h.junction, h.dir);
      const big = is(hover, 'signal', i) || is(selected, 'signal', i) ? 1.35 : 1;
      // The lamps face the drivers who are coming up to the line.
      const d = DIRS[h.dir];
      LAMPS.forEach((lamp, k) => {
        o.position.set(h.x - d.x, HEAD_Y + (1 - k) * 1.5, h.z - d.z);
        o.quaternion.identity();
        o.scale.setScalar((state === lamp ? 1.25 : 0.8) * big);
        o.updateMatrix();
        lamps.current!.setMatrixAt(i * 3 + k, o.matrix);
        lamps.current!.setColorAt(i * 3 + k, colour.set(state === lamp ? ON[lamp] : OFF[lamp]));
      });
    });
    lamps.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceColor!.needsUpdate = true;

    let shown = 0;
    SENSORS.forEach((s, i) => {
      if (!all && !is(hover, 'sensor', i) && !is(selected, 'sensor', i)) return;
      o.position.set(s.x, SENSOR_Y, s.z);
      aim.copy(AIM[i]).sub(o.position);
      const length = aim.length();
      o.quaternion.setFromUnitVectors(down, aim.normalize());
      o.scale.setScalar(length);
      o.updateMatrix();
      cones.current!.setMatrixAt(shown++, o.matrix);
    });
    cones.current!.count = shown;
    cones.current!.instanceMatrix.needsUpdate = true;

    let n = 0;
    if (all) {
      for (const v of engine.vehicles) {
        if (n === LABELS) break;
        const stop = v.route.stops[v.next];
        if (v.ambulance || !stop || stop.s - v.s > 60) continue;
        const label = labels[n++];
        if (label.id !== v.id) writeLabel(label, v.id);
        label.sprite.position.set(v.x, 5.5, v.z);
        label.sprite.visible = true;
      }
    }
    for (; n < LABELS; n++) labels[n].sprite.visible = false;
  });

  return (
    <group>
      <instancedMesh ref={poles} args={[undefined, undefined, HEADS.length + SENSORS.length]} frustumCulled={false}>
        <boxGeometry args={[0.4, 1, 0.4]} />
        <meshBasicMaterial color="#2a1c28" />
      </instancedMesh>
      <instancedMesh ref={boxes} args={[undefined, undefined, HEADS.length]} frustumCulled={false}>
        <boxGeometry args={[1.8, 4.8, 1]} />
        <meshBasicMaterial color="#2a1c28" />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[undefined, undefined, HEADS.length * 3]} frustumCulled={false}>
        <sphereGeometry args={[0.65, 10, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={cameras} args={[undefined, undefined, SENSORS.length]} frustumCulled={false}>
        <boxGeometry args={[1.2, 1, 2]} />
        <meshBasicMaterial color="#59627a" />
      </instancedMesh>
      <instancedMesh ref={cones} args={[cone, undefined, SENSORS.length]} frustumCulled={false}>
        <meshBasicMaterial color="#df5a49" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
      </instancedMesh>
      {labels.map((l, i) => <primitive key={i} object={l.sprite} />)}
    </group>
  );
}
