'use client';
import { useEffect, useState } from 'react';
import { useSim } from '../../store/useSim.ts';

export function HUD() {
  const { mode, paused, stats, last, toast, setMode, togglePause } = useSim();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setShow(true);
    const id = setTimeout(() => setShow(false), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const other = last[mode === 'ai' ? 'fixed' : 'ai'];
  const delta = stats.avgWait !== null && other ? Math.round((stats.avgWait / other - 1) * 100) : null;

  return (
    <>
      <p className={`toast glass ${show ? 'on' : ''}`} role="status">{toast}</p>
      <div className="hud glass" role="group" aria-label="Simulation controls">
        <button className="live" onClick={togglePause} aria-label={paused ? 'Resume the simulation' : 'Pause the simulation'}>
          <i className={paused ? 'off' : ''} />{paused ? 'PAUSED' : 'LIVE'}
        </button>
        <div className="seg" role="group" aria-label="Signal controller">
          <span className="pill" style={{ transform: `translateX(${mode === 'ai' ? 0 : 100}%)` }} />
          <button aria-pressed={mode === 'ai'} onClick={() => setMode('ai')}>AI</button>
          <button aria-pressed={mode === 'fixed'} onClick={() => setMode('fixed')}>Fixed</button>
        </div>
        <dl>
          <dt>Avg wait</dt>
          <dd>
            {stats.avgWait === null ? 'measuring' : `${stats.avgWait.toFixed(1)}s`}
            {delta !== null && delta !== 0 && <em className={delta < 0 ? 'good' : 'bad'}>{delta < 0 ? '▼' : '▲'}{Math.abs(delta)}%</em>}
          </dd>
        </dl>
        <dl className="flow">
          <dt>Flow</dt>
          <dd>{stats.flow ? `${stats.flow}/min` : '—'}</dd>
        </dl>
      </div>
    </>
  );
}
