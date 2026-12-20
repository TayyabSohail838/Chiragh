'use client';
import { useSim } from '../../store/useSim.ts';

const W = 320;
const H = 100;
const SAMPLES = 60;

/** Average wait over the last 60 samples. The mode that is not running stays as a ghost line. */
export function WaitChart() {
  const history = useSim((s) => s.history);
  const mode = useSim((s) => s.mode);
  const top = Math.max(5, ...history.ai, ...history.fixed) * 1.15;
  const points = (data: number[]) =>
    data.map((v, i) => `${(((SAMPLES - data.length + i) / (SAMPLES - 1)) * W).toFixed(1)},${(H - (v / top) * H).toFixed(1)}`).join(' ');
  const latest = (data: number[]) => (data.length ? `${data[data.length - 1].toFixed(1)}s` : 'no data yet');

  return (
    <div className="chart glass" id="wait-chart">
      <div className="chart-key">
        <span>Average wait, last 60s</span>
        <span><i className="key-ai" />AI {latest(history.ai)}</span>
        <span><i className="key-fixed" />Fixed {latest(history.fixed)}</span>
      </div>
      <svg viewBox={`0 -4 ${W} ${H + 8}`} role="img" aria-label={`Average wait chart. AI: ${latest(history.ai)}. Fixed timer: ${latest(history.fixed)}.`}>
        {[0, 0.5, 1].map((f) => <line key={f} className="grid-line" x1="0" x2={W} y1={H * f} y2={H * f} />)}
        <text x="0" y="10">{Math.round(top)}s</text>
        <polyline className={`line-fixed ${mode === 'fixed' ? '' : 'ghost'}`} points={points(history.fixed)} />
        <polyline className={`line-ai ${mode === 'ai' ? '' : 'ghost'}`} points={points(history.ai)} />
      </svg>
      {!history.fixed.length && <p className="chart-hint">Switch to Fixed to record its line.</p>}
    </div>
  );
}
