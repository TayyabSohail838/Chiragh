import { Crossing, Arrivals, SCENES, TYPES, RULES, GEO, STOP, ROADS, place, greenForArea, areaUsed } from './sim.js';
const $ = (id) => document.getElementById(id), DT = 0.1;
const NAMES = { motorbike: ['motorbike', 'motorbikes'], car: ['car', 'cars'], rickshaw: ['rickshaw', 'rickshaws'], bus: ['bus', 'buses'], truck: ['truck', 'trucks'], donkey_cart: ['donkey cart', 'donkey carts'], bicycle: ['bicycle', 'bicycles'], qingqi: ['qingqi', 'qingqis'], ambulance: ['ambulance', 'ambulances'] };
const ROAD = ['School road', 'Market road', 'Main road', 'Canal road'];
const list = (c) => Object.entries(c).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${NAMES[k][n === 1 ? 0 : 1]}`).join(', ');

/** A row of buttons where one is chosen. */
function pick(id, items, chosen, done) {
  const buttons = items.map(([value, label]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { set(value); done(value); }; b.dataset.value = value; return b; });
  const set = (v) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === String(v)))); $(id).append(...buttons); set(chosen); return set;
}

// ---- The two crossings
const CLOCK = { school_in: 8 * 60, school_out: 14 * 60, rush: 18 * 60, night: 23 * 60 };
let scene = 'school_in', speed = 4, paused = false, miss = 0, seed = 11, traffic, timer, ai, carry = 0;
function restart() {
  traffic = new Arrivals(seed, SCENES[scene].rates); timer = new Crossing('timer', { green: 30 }); ai = new Crossing('ai', { miss });
  ai.cameraOk = $('break').getAttribute('aria-pressed') !== 'true'; ambulance = null; $('amb-note').textContent = '';
  for (let t = 0; t < 60; t += DT) tick(); // Starts with one minute of traffic already on the road.
}
function tick() { const a = traffic.step(DT); timer.add(a); ai.add(a); timer.step(DT); ai.step(DT); }

let ambulance = null;
function watchAmbulance() {
  if (!ambulance) return; const took = (c) => { const v = c.ambulances.at(-1); return v?.through === undefined ? null : Math.round(v.through - v.born); }, a = took(ai), b = took(timer), on = ROAD[ambulance.road];
  $('amb-note').textContent = a === null ? `An ambulance is coming on ${on}.` : b === null ? `Green Signal let the ambulance through in ${a} seconds. With the normal timer it is still waiting.` : `The ambulance crossed in ${a} seconds with Green Signal and ${b} seconds with the normal timer.`;
}

function explain() {
  if (!ai.cameraOk) return 'The camera is not working. Using a normal 30 second timer until it is back.';
  const l = ai.log[0]; if (!l) return ''; const r = ROAD[l.road], g = Math.round(l.green);
  if (l.why === 'ambulance') return `Ambulance on ${r}. It goes first.`;
  if (l.why === 'backup') return 'The camera is back. Looking again at the next change.';
  if (l.why === 'late') return `${r} has waited long enough, so it goes next: ${list(l.counts) || 'nobody seen, checking anyway'}.`;
  if (l.why === 'empty') return 'No vehicles seen.';
  return `${r} gets ${g} seconds: ${list(l.counts)}.`;
}

// ---- Drawing
const VIEW = GEO.BOX + 45, CAR = ['#f4f5f3', '#d9dcd9', '#23282b', '#8f989b', '#8d1f25', '#274b78'], TRUCK = ['#b3271e', '#14638a', '#c9501c'];
function draw(id, c) {
  const cv = $(id), dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'), k = W / (2 * VIEW), VY = H / 2 / k; g.setTransform(dpr * k, 0, 0, dpr * k, (dpr * W) / 2, (dpr * H) / 2);
  const road = GEO.MEDIAN + 4 * GEO.HALF, B = GEO.BOX, box = (x, y, w, h, f, r = 0) => { g.fillStyle = f; g.beginPath(); r ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  box(-VIEW, -VY, 2 * VIEW, 2 * VY, '#93a58c');
  for (const [x, y, r] of [[-16, -30, 4], [-48, -36, 4.5], [-21, -38, 3.5], [51, -36, 4.5], [50, 34, 4.6], [42, 25, 4], [17, 34, 4], [-49, 33, 4.6], [-40, 37, 3.4], [-51, 14, 3.4]]) { g.fillStyle = '#6d8568'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#7d9576'; g.beginPath(); g.arc(x - r * .25, y - r * .25, r * .6, 0, 7); g.fill(); }
  for (const [x, y, w, h] of [[-45, -35, 20, 12], [23, 22, 14, 13], [-45, 18, 17, 11]]) { box(x + .8, y + .8, w, h, '#0002'); box(x, y, w, h, '#c9c0ad'); box(x + 1.2, y + 1.2, w - 2.4, h - 2.4, '#d8d0bf'); }
  // The school, next to its road
  box(21.8, -29.2, 27, 14, '#0002'); box(21, -30, 27, 14, '#a8473a'); box(22.2, -28.8, 24.6, 11.6, '#bb5647'); g.fillStyle = '#fff'; g.font = '900 5.4px Overpass, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SCHOOL', 34.5, -22.6);
  const asphalt = '#454d4f'; box(-road - 1.2, -VY, 2 * road + 2.4, 2 * VY, '#aab2ad'); box(-VIEW, -road - 1.2, 2 * VIEW, 2 * road + 2.4, '#aab2ad'); box(-B, -B, 2 * B, 2 * B, '#aab2ad'); box(-road, -VY, 2 * road, 2 * VY, asphalt); box(-VIEW, -road, 2 * VIEW, 2 * road, asphalt);
  g.fillStyle = asphalt; for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { g.beginPath(); g.moveTo(sx * road, sy * road); g.lineTo(sx * B, sy * road); g.quadraticCurveTo(sx * road, sy * road, sx * road, sy * B); g.fill(); }
  for (let r = 0; r < 4; r++) {
    g.save(); g.rotate((r * Math.PI) / 2); const far = VIEW;
    for (let y = B, i = 0; y < far; y += 2.4, i++) { const f = i % 2 ? '#f5c518' : '#1c2426'; box(-road - .55, y, .55, 2.4, f); box(road, y, .55, 2.4, f); box(-GEO.MEDIAN / 2, y, GEO.MEDIAN, 2.4, f); }
    g.fillStyle = '#e9ece8'; for (let y = B + 4; y < far; y += 6) { g.fillRect(-road / 2 - .35, y, .18, 3); g.fillRect(road / 2 + .2, y, .18, 3); }
    for (let x = -road + .5; x < road - .4; x += 1.25) g.fillRect(x, B - 2.6, .68, 2.1);
    g.restore();
  }
  for (const v of [...c.vehicles].sort((a, b) => TYPES[b.type].len - TYPES[a.type].len)) vehicle(g, v, c.t);
  // Lights: one big lamp for each road, with seconds left on the green one
  const at = [[13.5, -15.5], [15.5, 13.5], [-13.5, 15.5], [-15.5, -13.5]];
  for (let r = 0; r < 4; r++) {
    const l = c.light(r), [x, y] = at[r], f = l === 'green' ? '#1fc274' : l === 'yellow' ? '#ffc93d' : '#e2382f'; g.fillStyle = '#1c2426'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); g.fillStyle = f; g.beginPath(); g.arc(x, y, 4.1, 0, 7); g.fill();
    if (l === 'green') { g.fillStyle = '#06331d'; g.font = '900 5px Overpass, sans-serif'; g.fillText(String(Math.max(0, Math.ceil(c.left))), x, y + .5); }
    const q = c.queue(r), p = [[21, -VY + 5.5], [VIEW - 12.5, 15], [-21, VY - 5.5], [-VIEW + 12.5, -15]][r]; box(p[0] - 11, p[1] - 4, 22, 8, '#1c2426e8', 1.6); g.fillStyle = q > 25 ? '#ff9d94' : '#fff'; g.font = '700 4.1px Overpass, sans-serif'; g.fillText(`${q} waiting`, p[0], p[1] + .5);
  }
  if (c.mode === 'ai') { if (miss > 0) box(-VIEW, -VY, 2 * VIEW, 2 * VY, miss > .4 ? '#dfe5e199' : '#dfe5e155'); if (!c.cameraOk) { box(-34, -5, 68, 10, '#c22a25', 2); g.fillStyle = '#fff'; g.font = '900 4.6px Overpass, sans-serif'; g.fillText('CAMERA OFF: TIMER MODE', 0, .6); } }
}
function vehicle(g, v, t) {
  const p = place(v), T = TYPES[v.type], L = T.len, W = T.wid; g.save(); g.translate(p.x, p.y); g.rotate(p.a); const r = (x, y, w, h, f, q = .3) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, q); g.fill(); };
  if (v.type === 'motorbike') { r(-L / 2, -.25, L, .5, '#14181a', .2); g.fillStyle = ['#f0ede4', '#c8452f', '#3c6ea5', '#e3b23c'][Math.floor(v.tint * 4)]; g.beginPath(); g.arc(-.15, 0, .55, 0, 7); g.fill(); }
  else if (v.type === 'car') { r(-L / 2, -W / 2, L, W, CAR[Math.floor(v.tint * CAR.length)], .55); r(-L * .22, -W * .4, L * .46, W * .8, '#10161a99', .3); }
  else if (v.type === 'rickshaw') { r(-L / 2, -W / 2, L * .74, W, '#1d7a43', .25); r(-L * .42, -W * .36, L * .5, W * .72, '#f1c40f', .2); r(L * .2, -.3, L * .3, .6, '#1d7a43', .25); }
  else if (v.type === 'bus') { r(-L / 2, -W / 2, L, W, '#eef0ea', .4); r(-L / 2, -W / 2, L * .28, W, '#d8432f', .4); r(L * .32, -W * .42, L * .12, W * .84, '#223036', .2); }
  else if (v.type === 'truck') { r(-L / 2, -W / 2, L * .72, W, TRUCK[Math.floor(v.tint * 3)], .2); for (let i = 0; i < 4; i++) r(-L / 2 + .45 + i * 1.2, -W * .34, .55, W * .68, ['#ffd23f', '#fff', '#2ec4b6', '#ffd23f'][i], .1); r(L * .25, -W * .46, L * .25, W * .92, '#f0a202', .3); }
  else if (v.type === 'donkey_cart') { r(-L / 2, -W / 2, L * .55, W, '#9b6b3d', .15); r(L * .08, -.28, L * .42, .56, '#75695e', .25); }
  else { r(-L / 2, -W / 2, L, W, '#fff', .4); r(-L * .3, -W * .16, L * .36, W * .32, '#d21f1f', .1); r(-L * .18, -W * .4, L * .12, W * .8, '#d21f1f', .1); g.fillStyle = Math.floor(t * 4) % 2 ? '#ff2d2d' : '#2d6bff'; g.beginPath(); g.arc(L * .22, 0, .7, 0, 7); g.fill(); }
  g.restore();
}

const clock = () => { const m = CLOCK[scene] + Math.floor(timer.t / 60), h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
let last = performance.now(), text = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!paused) { carry += dt * speed; const until = performance.now() + 24; while (carry >= DT) { tick(); carry -= DT; if (performance.now() > until) { carry = 0; break; } } }
  draw('c-timer', timer); draw('c-ai', ai);
  if (now - text > 250) { text = now; $('w-timer').textContent = Math.round(timer.averageWait); $('w-ai').textContent = Math.round(ai.averageWait); $('says-ai').textContent = explain(); $('says-timer').textContent = `${clock()}. 30 seconds for every road, always.`; watchAmbulance(); }
  requestAnimationFrame(frame);
}
pick('scenes', [['school_in', '8 AM, school opens'], ['school_out', '2 PM, school closes'], ['rush', 'Evening, all roads busy'], ['night', 'Quiet night']], scene, (v) => { scene = v; restart(); });
pick('speed', [[1, 'Real speed'], [4, '4× faster'], [12, '12× faster']], speed, (v) => { speed = v; });
pick('weather', [[0, 'Clear'], [0.3, 'Rain or night'], [0.5, 'Thick fog']], miss, (v) => { miss = v; ai.miss = v; });
$('pause').onclick = () => { paused = !paused; $('pause').textContent = paused ? 'Continue' : 'Pause'; };
$('restart').onclick = () => { seed++; restart(); };
$('break').onclick = () => { const off = ai.cameraOk; ai.cameraOk = !off; $('break').setAttribute('aria-pressed', String(off)); $('break').textContent = off ? 'Repair the camera' : 'Break the camera'; };
$('ambulance').onclick = () => { const road = [1, 2, 3, 0].find((r) => r !== timer.road && r !== ai.road) ?? 1; ambulance = traffic.make(road, 'ambulance'); timer.add([ambulance]); ai.add([ambulance]); watchAmbulance(); };
restart(); requestAnimationFrame(frame);

// ---- The real camera
const video = $('video'), overlay = $('boxes'), LOOKS = { normal: '', night: 'brightness(.28) contrast(.9)', fog: 'contrast(.35) brightness(1.35) blur(2px)' };
const shot = document.createElement('canvas'); // The picture YOLO is looking at now, so the boxes always fit it
let worker, ready = false, running = false, look = 'normal', waiting = false, recent = [];
function startWorker() {
  if (worker) return; $('seen').textContent = 'Loading YOLO (50 MB, first time only)'; worker = new Worker('detect.worker.js', { type: 'module' });
  worker.onerror = () => { $('seen').textContent = 'YOLO could not start in this browser. Use a new version of Chrome or Edge.'; };
  worker.onmessage = ({ data }) => { if (data.error) { waiting = false; $('seen').textContent = `YOLO stopped: ${data.error}`; return; } if (data.ready) { ready = true; return look_(); } waiting = false; show(data); if (running) look_(); };
  fetch('vendor/model.json').then((r) => r.json()).then((m) => worker.postMessage({ ...m, model: new URL(`vendor/${m.file}`, location.href).href })).catch(() => { $('seen').textContent = 'YOLO could not load. Check that the folder web/vendor is complete, then open the page again.'; });
}
async function look_() { if (!ready || waiting || video.readyState < 2) return; waiting = true; try { const b = await createImageBitmap(video); shot.width = b.width; shot.height = b.height; shot.getContext('2d').drawImage(b, 0, 0); worker.postMessage({ frame: b, filter: LOOKS[look] }, [b]); } catch { waiting = false; } }
function show({ boxes, ms }) {
  if (video.error) return;
  const w = (overlay.width = video.videoWidth), h = (overlay.height = video.videoHeight), g = overlay.getContext('2d'), u = w / 1280; g.drawImage(shot, 0, 0); g.font = `700 ${18 * u}px Overpass, sans-serif`; g.lineWidth = 3 * u;
  const counts = {}; for (const b of boxes) { counts[b.type] = (counts[b.type] ?? 0) + 1; g.strokeStyle = '#3ed68d'; g.strokeRect(b.x, b.y, b.w, b.h); const s = NAMES[b.type][0], tw = g.measureText(s).width + 12 * u, y = Math.max(0, b.y - 24 * u); g.fillStyle = '#3ed68d'; g.fillRect(b.x - 1.5 * u, y, tw, 24 * u); g.fillStyle = '#0b2a1b'; g.fillText(s, b.x + 5 * u, y + 18 * u); }
  // The middle of the last 5 looks, so one missed vehicle does not change the light.
  recent.push(areaUsed(counts)); if (recent.length > 5) recent.shift(); const mid = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)], green = greenForArea(mid);
  $('seen').textContent = list(counts) || 'No vehicles'; $('urgent').hidden = !counts.ambulance; $('area').textContent = `${Math.round(mid)} m²`; $('green').textContent = green; $('speed-note').textContent = `YOLO looked at this picture in ${(ms / 1000).toFixed(1)} seconds, on this laptop.`;
}
video.addEventListener('error', () => { recent = []; overlay.width = overlay.width; $('seen').textContent = 'This browser cannot play that file. Try an MP4 video.'; $('urgent').hidden = true; $('area').textContent = $('green').textContent = '–'; $('speed-note').textContent = ''; });
video.addEventListener('seeked', look_); video.addEventListener('loadeddata', () => { recent = []; if (ready) look_(); });
const play = async () => { startWorker(); running = true; video.playbackRate = video.src.includes('/media/') && !video.srcObject ? 0.5 : 1; $('play').textContent = 'Stop the camera'; await video.play().catch(() => {}); look_(); };
$('play').onclick = () => { if (running) { running = false; video.pause(); $('play').textContent = 'Start the camera'; } else play(); };
const stopStream = () => { video.srcObject?.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
$('file').onchange = (e) => { const f = e.target.files[0]; if (!f) return; setRoad(); stopStream(); if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src); video.src = URL.createObjectURL(f); play(); };
$('webcam').onclick = async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: 1280 } }); setRoad(); stopStream(); video.srcObject = s; play(); } catch { $('seen').textContent = 'The browser did not allow the camera.'; } };
const ROADS_SEEN = [['lahore-crossing', 'Lahore crossing'], ['lahore-queue', 'Lahore queue'], ['islamabad', 'Islamabad'], ['karachi', 'Karachi'], ['rain', 'In the rain'], ['night', 'At night']];
const setRoad = pick('road', ROADS_SEEN, 'lahore-crossing', (v) => { stopStream(); if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src); video.src = `media/${v}.mp4`; $('file').value = ''; play(); });
pick('look', [['normal', 'Normal picture'], ['night', 'Make it dark'], ['fog', 'Add fog']], look, (v) => { look = v; $('boxes').style.filter = video.style.filter = LOOKS[v]; recent = []; look_(); });
new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); startWorker(); } }, { rootMargin: '200px' }).observe(video);

// ---- Results, made by `npm run compare`
const LABEL = { school_in: '8 AM, school opens', school_out: '2 PM, school closes', rush: 'Evening, all roads busy', night: 'Quiet night' };
fetch('results.json').then((r) => r.json()).then((all) => {
  const top = Math.max(...Object.values(all).map((s) => s.timer));
  for (const [k, s] of Object.entries(all)) { const d = document.createElement('div'); d.className = 'scene'; const h = document.createElement('h3'); h.textContent = LABEL[k]; const rows = document.createElement('div');
    for (const [cls, n, name] of [['t', s.timer, 'normal timer, 30 seconds'], ['', s.expert, 'perfectly set timer'], ['a', s.ai, 'Green Signal']]) { const r = document.createElement('div'); r.className = `row ${cls}`; const i = document.createElement('i'); i.style.width = `${(n / top) * 62}%`; const b = document.createElement('b'); b.textContent = Math.round(n); const t = document.createElement('span'); t.textContent = name; r.append(i, b, t); rows.append(r); }
    d.append(h, rows); $('chart').append(d); }
}).catch(() => { $('chart').textContent = 'Run "npm run compare" to make the results.'; });
