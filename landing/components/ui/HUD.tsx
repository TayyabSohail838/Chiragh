'use client';
import { Ambulance, ChevronUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSim } from '../../store/useSim.ts';
import { Count } from './Count.tsx';
import { Toast } from './Toast.tsx';
import { WaitChart } from './WaitChart.tsx';

export function HUD() {
  const mode = useSim((s) => s.mode);
  const paused = useSim((s) => s.paused);
  const stats = useSim((s) => s.stats);
  const last = useSim((s) => s.last);
  const section = useSim((s) => s.section);
  const ambulance = useSim((s) => s.ambulance);
  const setMode = useSim((s) => s.setMode);
  const togglePause = useSim((s) => s.togglePause);
  const requestAmbulance = useSim((s) => s.requestAmbulance);
  const [open, setOpen] = useState(false);
  const [hot, setHot] = useState(false);
  const [spoken, setSpoken] = useState('');

  useEffect(() => {
    if (section !== 'demo') return;
    setHot(true);
    const id = setTimeout(() => setHot(false), 4000);
    return () => { clearTimeout(id); setHot(false); };
  }, [section]);

  // Screen readers get a summary now and then, not every stats update.
  useEffect(() => {
    const id = setInterval(() => {
      const { stats: s, mode: m, paused: p } = useSim.getState();
      if (!p && s.avgWait !== null) setSpoken(`${m === 'ai' ? 'AI' : 'Fixed timer'}: average wait ${Math.round(s.avgWait)} seconds, ${s.flow} vehicles per minute.`);
    }, 15000);
    return () => clearInterval(id);
  }, []);

  const other = last[mode === 'ai' ? 'fixed' : 'ai'];
  const delta = stats.avgWait !== null && other ? Math.round((stats.avgWait / other - 1) * 100) : null;
  const cooldown = Math.min(1, Math.max(0, ambulance.cooldown));

  return (
    <div className="dock" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <Toast />
      {open && <WaitChart />}
      <div className={`hud glass ${open ? 'open' : ''} ${hot ? 'hot' : ''}`} role="group" aria-label="Simulation controls">
        <button className="live" onClick={togglePause} aria-label={paused ? 'Resume the simulation' : 'Pause the simulation'}>
          <i className={paused ? 'off' : ''} />{paused ? 'PAUSED' : 'LIVE'}
        </button>
        <div className="seg" role="group" aria-label="Signal controller">
          <span className="pill" style={{ transform: `translateX(${mode === 'ai' ? 0 : 100}%)` }} />
          <button aria-pressed={mode === 'ai'} onClick={() => setMode('ai')}>AI</button>
          <button aria-pressed={mode === 'fixed'} onClick={() => setMode('fixed')}>Fixed</button>
        </div>
        <dl className="wait" onClick={() => setOpen((o) => !o)}>
          <dt>Avg wait</dt>
          <dd>
            {stats.avgWait === null ? <small>measuring</small> : <Count value={stats.avgWait} digits={1} suffix="s" />}
            {delta !== null && delta !== 0 && <em className={delta < 0 ? 'good' : 'bad'}>{delta < 0 ? '▼' : '▲'}{Math.abs(delta)}%</em>}
          </dd>
        </dl>
        <dl className="flow">
          <dt>Flow</dt>
          <dd>{stats.flow ? <Count value={stats.flow} suffix="/min" /> : '—'}</dd>
        </dl>
        <button className="send" onClick={requestAmbulance} disabled={ambulance.active} aria-label={ambulance.active ? 'Ambulance on the way' : 'Send ambulance'}>
          <span className="send-icon">
            <Ambulance size={18} strokeWidth={1.5} aria-hidden="true" />
            {ambulance.active && (
              <svg viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="14" />
                <circle cx="16" cy="16" r="14" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - cooldown} />
              </svg>
            )}
          </span>
          <span className="send-text">{ambulance.active ? 'On the way' : 'Send ambulance'}</span>
        </button>
        <button className="more" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="wait-chart" aria-label={open ? 'Hide the wait chart' : 'Show the wait chart'}>
          <ChevronUp size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">{spoken}</p>
    </div>
  );
}
