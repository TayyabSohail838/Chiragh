import { create } from 'zustand';
import type { Mode, Stats } from '../sim/engine.ts';

type State = {
  mode: Mode;
  paused: boolean;
  stats: Stats;
  /** Last average wait seen in each mode, so the HUD can compare them. */
  last: Record<Mode, number | null>;
  toast: string;
  setMode: (mode: Mode) => void;
  togglePause: () => void;
  report: (mode: Mode, stats: Stats) => void;
};

export const useSim = create<State>((set) => ({
  mode: 'ai',
  paused: false,
  stats: { avgWait: null, flow: 0, cars: 0 },
  last: { ai: null, fixed: null },
  toast: '',
  setMode: (mode) => set((s) => (s.mode === mode ? s : {
    mode,
    stats: { ...s.stats, avgWait: null, flow: 0 },
    toast: mode === 'fixed' ? 'Fixed timer: every light gets 20s' : 'AI: green time follows the traffic',
  })),
  togglePause: () => set((s) => ({ paused: !s.paused })),
  report: (mode, stats) => set((s) => (mode !== s.mode ? s : {
    stats,
    last: stats.avgWait === null ? s.last : { ...s.last, [mode]: stats.avgWait },
  })),
}));
