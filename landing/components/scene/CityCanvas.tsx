'use client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, ChromaticAberration, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useState } from 'react';
import { PerspectiveCamera, Vector2 } from 'three';
import { City } from './City.tsx';
import { Traffic } from './Traffic.tsx';

/** The hero shot: a high view at about 50° with a slow orbit, pushed right to leave room for text. */
function Camera({ small, still }: { small: boolean; still: boolean }) {
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  useEffect(() => {
    camera.setViewOffset(size.width, size.height, small ? 0 : -size.width * 0.19, small ? size.height * 0.17 : 0, size.width, size.height);
    return () => camera.clearViewOffset();
  }, [camera, size, small]);
  useFrame(({ clock }) => {
    const a = 0.5 + (still ? 0 : Math.sin(clock.elapsedTime * 0.04) * 0.3);
    const r = small ? 420 : 285;
    camera.position.set(Math.sin(a) * r * 0.64, r * 0.77, Math.cos(a) * r * 0.64);
    camera.lookAt(0, 0, 0);
  });
  return null;
}

export default function CityCanvas() {
  const [small] = useState(() => window.innerWidth < 768);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [gl] = useState(() => !!document.createElement('canvas').getContext('webgl2'));
  if (!gl) return <p className="nogl">The 3D city needs WebGL, which this browser does not offer.</p>;
  return (
    <Canvas dpr={[1, 1.75]} camera={{ fov: 42, near: 1, far: 1200 }} gl={{ antialias: true }}>
      <color attach="background" args={['#020814']} />
      <fog attach="fog" args={['#020814', small ? 420 : 310, small ? 760 : 600]} />
      <Camera small={small} still={still} />
      <City />
      <Traffic max={small ? 40 : 120} />
      <EffectComposer>
        <Bloom mipmapBlur luminanceThreshold={0.35} intensity={0.75} />
        <Vignette eskil={false} offset={0.25} darkness={0.7} />
        <ChromaticAberration offset={new Vector2(small ? 0 : 0.0005, small ? 0 : 0.0005)} radialModulation modulationOffset={0.4} />
      </EffectComposer>
    </Canvas>
  );
}
