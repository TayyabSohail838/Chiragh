'use client';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { useEffect, useState } from 'react';
import { AmbulanceView } from './Ambulance.tsx';
import { CameraRig } from './CameraRig.tsx';
import { City } from './City.tsx';
import { Director } from './Director.tsx';
import { DecidePanel, GreenWave, Ripple } from './Effects.tsx';
import { Picker } from './Picker.tsx';
import { Signals } from './Signals.tsx';
import { Traffic } from './Traffic.tsx';
import { createWorld } from './shared.ts';
import { PAPER } from './models.ts';

/** Sharpness at each quality step; step 0 is the best. */
const DPR: [number, number][] = [[1, 1.75], [1, 1.25], [0.8, 1]];

export default function CityCanvas() {
  const [device] = useState(() => {
    const width = window.innerWidth;
    return {
      small: width < 768,
      max: width < 768 ? 40 : width < 1280 ? 80 : 120,
      still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      gl: !!document.createElement('canvas').getContext('webgl2'),
    };
  });
  const [world] = useState(() => createWorld(device.max, device.still));
  const [quality, setQuality] = useState(0);
  // Fewer cars when the device cannot keep up.
  useEffect(() => { world.engine.max = Math.round(device.max * [1, 0.75, 0.55][quality]); }, [world, device, quality]);

  if (!device.gl) return <p className="nogl">The 3D city needs WebGL, which this browser does not offer.</p>;
  return (
    <Canvas flat dpr={DPR[quality]} camera={{ fov: 14, near: 10, far: 6000 }} gl={{ antialias: true }} style={{ touchAction: 'pan-y' }}>
      <color attach="background" args={[PAPER]} />
      <PerformanceMonitor
        flipflops={3}
        onDecline={() => setQuality((q) => Math.min(2, q + 1))}
        onIncline={() => setQuality((q) => Math.max(0, q - 1))}
        onFallback={() => setQuality(2)}
      />
      {/* Order matters: the simulation steps first, then things are drawn, then the camera, then picking. */}
      <Director world={world} />
      <City world={world} />
      <Traffic world={world} />
      <Signals world={world} />
      <AmbulanceView world={world} />
      <Ripple world={world} />
      <GreenWave world={world} />
      <CameraRig world={world} />
      <Picker world={world} />
      <DecidePanel world={world} />
    </Canvas>
  );
}
