'use client';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { recordDecisions } from '../../lib/inspect.ts';
import { useSim, type SectionId } from '../../store/useSim.ts';
import { STEP, type World } from './shared.ts';

const DEMAND: Partial<Record<SectionId, number>> = { problem: 2.2, cta: 0.45 };
/** Pause before another ambulance is sent while the emergency section stays open. */
const AGAIN = 8;

/** Runs the simulation, sets the city's state for each section, and looks after the ambulance. */
export function Director({ world }: { world: World }) {
  const t = useRef({
    carry: 0, report: 0, section: '', requests: useSim.getState().requests,
    /** An ambulance is out; `other` is its trip time with the other controller. */
    out: false, other: null as number | null, mixed: false, idle: 0,
  });

  useFrame((_, delta) => {
    const c = t.current;
    const { engine } = world;
    const s = useSim.getState();
    const dt = Math.min(delta, 0.1);
    if (world.intro < 1) world.intro = Math.min(1, world.intro + Math.min(delta, 0.1) / 2.6);
    if (engine.mode !== s.mode) {
      engine.setMode(s.mode);
      if (c.out) { c.mixed = true; world.fixedSeconds = null; } // a half-and-half trip cannot be compared
    }
    engine.demand = DEMAND[s.section] ?? 1;

    const send = () => {
      if (!engine.dispatch()) return;
      // Time the same traffic with the other controller.
      c.other = engine.compare(engine.mode === 'ai' ? 'fixed' : 'ai');
      world.fixedSeconds = engine.mode === 'ai' ? c.other : null;
      c.mixed = false;
      c.out = true;
      s.setAmbulance({ active: true, cooldown: 1, cleared: 0, total: engine.ambulance!.total, seconds: null, saved: null });
      if (s.section !== 'emergency') s.say('Ambulance dispatched', { tone: 'warn', follow: true });
    };

    if (s.requests !== c.requests) { c.requests = s.requests; send(); }
    if (s.section !== c.section) {
      c.section = s.section;
      c.idle = 0;
      if (s.section === 'emergency' && !c.out) send();
    }

    if (!s.paused) {
      c.carry += dt * (world.still ? 0.6 : 1);
      while (c.carry >= STEP) {
        engine.step(STEP);
        recordDecisions(engine, world.decisions);
        c.carry -= STEP;
      }
      if (!c.out && s.section === 'emergency' && (c.idle += dt) > AGAIN) { c.idle = 0; send(); }
    }

    if (c.out && !engine.ambulance) {
      c.out = false;
      c.idle = 0;
      world.fixedSeconds = null;
      const trip = engine.arrival;
      if (trip) {
        const seconds = Math.round(trip.seconds);
        const saved = c.mixed || c.other === null
          ? null
          : Math.round(trip.mode === 'ai' ? c.other - trip.seconds : trip.seconds - c.other);
        const versus = !saved ? '' : trip.mode === 'ai'
          ? ` · ${Math.abs(saved)}s ${saved > 0 ? 'faster' : 'slower'} than Fixed timer`
          : ` · ${Math.abs(saved)}s ${saved > 0 ? 'slower' : 'faster'} than with AI`;
        s.setAmbulance({ active: false, cooldown: 0, cleared: useSim.getState().ambulance.total, seconds, saved });
        s.say(`Arrived in ${seconds}s${versus}`, { tone: trip.mode === 'ai' && (saved ?? 0) >= 0 ? 'good' : 'bad' });
      }
      s.setFollow(false);
    }

    c.report += delta;
    if (c.report < 0.25) return;
    c.report = 0;
    s.report(engine.mode, engine.stats());
    const a = engine.ambulance;
    if (a) {
      const travelled = engine.vehicle(a.id)?.s ?? 0;
      s.setAmbulance({ active: true, cleared: a.cleared, total: a.total, cooldown: Math.max(0.02, 1 - travelled / a.route.length) });
    }
  });
  return null;
}
