import { create } from 'zustand';
import type { Mode, Stats } from '../sim/engine.ts';

export type SectionId = 'hero' | 'problem' | 'detect' | 'decide' | 'control' | 'demo' | 'emergency' | 'impact' | 'features' | 'cta';
export type Selection = { kind: 'car' | 'signal' | 'road' | 'ambulance' | 'sensor' | 'center'; id: number };
export type Tone = 'good' | 'bad' | 'warn';
export type CardData = {
  title: string;
  rows: { label: string; value: string; tone?: Tone }[];
  bars?: { label: string; value: number; max: number }[];
  ring?: { left: number; total: number; tone: Tone };
  note?: string;
  /** Show the "AI vision" toggle (sensor cards). */
  vision?: boolean;
};
export type AmbulanceState = {
  active: boolean;
  /** 0 = ready, 1 = just dispatched. */
  cooldown: number;
  cleared: number;
  total: number;
  /** Trip time of the last arrival, and seconds saved against the fixed timer for the same traffic. */
  seconds: number | null;
  saved: number | null;
};
export type Toast = { id: number; text: string; tone?: Tone; follow?: boolean };

type State = {
  /** The mode the simulation runs in now. */
  mode: Mode;
  /** The mode the visitor chose; some sections override it for a while. */
  chosen: Mode;
  paused: boolean;
  stats: Stats;
  /** Last average wait seen in each mode, so the HUD can compare them. */
  last: Record<Mode, number | null>;
  /** Average wait, one sample a second, newest last, at most 60. */
  history: Record<Mode, number[]>;
  section: SectionId;
  selected: Selection | null;
  card: CardData | null;
  vision: boolean;
  ambulance: AmbulanceState;
  /** Goes up by one each time somebody asks for an ambulance. */
  requests: number;
  /** The camera chases the ambulance while this is true. */
  follow: boolean;
  toast: Toast | null;
  setMode: (mode: Mode) => void;
  togglePause: () => void;
  report: (mode: Mode, stats: Stats) => void;
  setSection: (section: SectionId) => void;
  select: (selected: Selection | null) => void;
  setCard: (card: CardData | null) => void;
  toggleVision: () => void;
  requestAmbulance: () => void;
  setAmbulance: (ambulance: Partial<AmbulanceState>) => void;
  setFollow: (follow: boolean) => void;
  say: (text: string, extra?: Pick<Toast, 'tone' | 'follow'>) => void;
};

let toastId = 0;
let lastSample = 0;
const run = (s: State, mode: Mode) =>
  s.mode === mode ? {} : { mode, stats: { ...s.stats, avgWait: null, flow: 0 }, history: { ...s.history, [mode]: [] } };

export const useSim = create<State>((set) => ({
  mode: 'ai',
  chosen: 'ai',
  paused: false,
  stats: { avgWait: null, flow: 0, cars: 0 },
  last: { ai: null, fixed: null },
  history: { ai: [], fixed: [] },
  section: 'hero',
  selected: null,
  card: null,
  vision: false,
  ambulance: { active: false, cooldown: 0, cleared: 0, total: 3, seconds: null, saved: null },
  requests: 0,
  follow: false,
  toast: null,
  setMode: (mode) => set((s) => (s.mode === mode ? { chosen: mode } : {
    ...run(s, mode),
    chosen: mode,
    toast: { id: ++toastId, text: mode === 'fixed' ? 'Switched to Fixed timer: every light gets 20s' : 'AI: green time follows the traffic' },
  })),
  togglePause: () => set((s) => ({ paused: !s.paused })),
  report: (mode, stats) => set((s) => {
    if (mode !== s.mode) return s;
    if (stats.avgWait === null) return { stats };
    const now = Date.now();
    const sample = now - lastSample >= 1000 && !s.paused;
    if (sample) lastSample = now;
    return {
      stats,
      last: { ...s.last, [mode]: stats.avgWait },
      history: sample ? { ...s.history, [mode]: [...s.history[mode], stats.avgWait].slice(-60) } : s.history,
    };
  }),
  // "The problem" shows the fixed timer; leaving it gives the visitor's choice back.
  setSection: (section) => set((s) => (s.section === section ? s : {
    section,
    selected: null,
    card: null,
    follow: false,
    ...run(s, section === 'problem' ? 'fixed' : s.chosen),
  })),
  select: (selected) => set({ selected, card: null }),
  setCard: (card) => set({ card }),
  toggleVision: () => set((s) => ({ vision: !s.vision })),
  requestAmbulance: () => set((s) => ({ requests: s.requests + 1 })),
  setAmbulance: (ambulance) => set((s) => ({ ambulance: { ...s.ambulance, ...ambulance } })),
  setFollow: (follow) => set({ follow }),
  say: (text, extra) => set({ toast: { id: ++toastId, text, ...extra } }),
}));
