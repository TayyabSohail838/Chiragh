'use client';
import { useEffect, useRef, useState } from 'react';
import { ask, list, WHY, type Box, type State } from '../Dashboard.tsx';

type Point = [number, number];
const NAMES = ['Road 1', 'Road 2', 'Road 3', 'Road 4'];
// Measured on junction.mp4, as parts of its width and height. Road i comes in between corner i and corner i + 1.
const CENTRE: Point = [0.437, 0.555];
const CORNERS: Point[] = [[0.039, 0.611], [0.375, 0.181], [0.836, 0.43], [0.5, 0.99]];
// Where each signal is drawn.
const LAMPS: Point[] = [[0.12, 0.3], [0.68, 0.17], [0.82, 0.8], [0.16, 0.86]];
const COLOUR = { red: '#e2382f', yellow: '#ffc93d', green: '#1fc274' };

/** Draws the picture the backend looked at, its boxes and the four signals. */
function draw(canvas: HTMLCanvasElement, full: HTMLCanvasElement, boxes: (Box & { road: number })[], r: number, state: State) {
  const w = (canvas.width = full.width);
  const h = (canvas.height = full.height);
  const g = canvas.getContext('2d')!;
  const u = w / 1280;
  g.drawImage(full, 0, 0);
  g.lineWidth = 3 * u;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const b of boxes) {
    g.strokeStyle = b.road < 0 ? '#c9cfcc' : COLOUR[state.roads[b.road].light];
    g.strokeRect(b.x / r, b.y / r, b.w / r, b.h / r);
  }
  LAMPS.forEach(([x, y], i) => {
    const { light } = state.roads[i];
    g.fillStyle = '#1c2426';
    g.beginPath(); g.arc(x * w, y * h, 36 * u, 0, 7); g.fill();
    g.fillStyle = COLOUR[light];
    g.beginPath(); g.arc(x * w, y * h, 30 * u, 0, 7); g.fill();
    g.fillStyle = light === 'red' ? '#fff' : '#1c2426';
    g.font = `700 ${light === 'red' ? 17 * u : 28 * u}px sans-serif`;
    g.fillText(light === 'red' ? NAMES[i] : String(state.left), x * w, y * h);
  });
}

export function Junction() {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<State | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let alive = true;
    const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const small = document.createElement('canvas');
    const g = small.getContext('2d', { willReadFrequently: true })!;
    const full = document.createElement('canvas');
    const run = async () => {
      const v = video.current!;
      v.playbackRate = 0.25; // The clip is sped up.
      v.play().catch(() => {});
      let size = 0;
      while (alive) {
        try {
          if (!size) size = small.width = small.height = (await ask<State>('/api/junction')).size;
          if (v.readyState >= 2 && !v.seeking && !document.hidden) {
            const w = (full.width = v.videoWidth);
            const h = (full.height = v.videoHeight);
            const r = Math.min(size / w, size / h);
            full.getContext('2d')!.drawImage(v, 0, 0);
            g.fillStyle = 'rgb(114,114,114)';
            g.fillRect(0, 0, size, size);
            g.drawImage(full, 0, 0, w * r, h * r);
            const at = [CENTRE, ...CORNERS].flatMap(([x, y]) => [x * w * r, y * h * r]).join();
            const answer = await ask<{ boxes: (Box & { road: number })[]; state: State }>(`/api/junction?at=${at}`, {
              method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: g.getImageData(0, 0, size, size).data,
            });
            if (!alive) return;
            draw(canvas.current!, full, answer.boxes, r, answer.state);
            setState(answer.state);
            setDown(false);
          }
        } catch {
          if (alive) setDown(true);
          await pause(2000);
        }
        await pause(100);
      }
    };
    run();
    return () => { alive = false; };
  }, []);

  const road = state?.road ?? null;
  const headline = road === null ? 'Starting the camera.'
    : state!.phase === 'green' ? `Green now: ${NAMES[road]}, ${state!.left} seconds left.`
    : state!.phase === 'yellow' ? `${NAMES[road]} is on yellow.` : 'All roads are red before the next green.';

  return (
    <main className="dash">
      <header className="dash-top glass">
        <a className="logo" href="/"><i />Green Signal</a>
        <h1>One camera, four roads</h1>
        <a className="link" href="/dashboard">Back to the dashboard</a>
      </header>
      <p className="now" role="status">{headline}</p>
      {down && <p className="problem" role="alert">The backend is not answering. Start it with “npm start” in the green-signal folder.</p>}
      <div className="junction glass">
        <div className="screen">
          <video ref={video} src="/junction.mp4" muted loop playsInline />
          <canvas ref={canvas} role="img" aria-label="The junction, with a box around each vehicle and a signal on each road" />
        </div>
      </div>
      <div className="roads">
        {NAMES.map((name, i) => {
          const s = state?.roads[i];
          return (
            <article key={name} className="road glass" data-light={s?.live ? s.light : undefined}>
              <div className="road-head">
                <h2>{name}</h2>
                <span className="lamp">{!s?.live ? 'Starting' : s.light === 'red' ? 'Red' : `${s.light === 'green' ? 'Green' : 'Yellow'} ${state!.left} s`}</span>
              </div>
              <p className="seen">{s?.live ? list(s.counts) || 'No vehicles' : 'Waiting for the backend'}</p>
              <p className="figures"><span><b>{s?.area ?? 0}</b> m² of road used</span><span><b>{s?.green ?? 0}</b> s of green needed</span></p>
            </article>
          );
        })}
      </div>
      <h2>Last green lights</h2>
      <ul className="log">
        {state?.log.length ? state.log.map((e, n) => (
          <li key={n}>{NAMES[e.road]}: {e.green} seconds, {WHY[e.why]}{list(e.counts) ? ` (${list(e.counts)})` : ''}.</li>
        )) : <li>None yet.</li>}
      </ul>
      <p className="small">A real four-way junction (Mixkit, free licence), played slower because the clip is sped up. The boxes have the colour of their road’s signal; grey vehicles are already in the middle. The video is recorded, so its drivers follow the old signals, not ours. Vehicles driving away from the junction are counted too.</p>
    </main>
  );
}
