// Clicks through the whole page in a real Chrome. Optional, only for testing.
// Usage: npm start in one window. In a second one: npm install --no-save playwright-core, then node qa/browser.mjs
import { chromium } from 'playwright-core';
const URL_ = process.env.URL ?? 'http://localhost:4200', browser = await chromium.launch({ channel: 'chrome' }); let bad = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, info); };
const text = (p, s) => p.locator(s).textContent(), click = (p, name) => p.getByRole('button', { name, exact: true }).click(), wait = (p, s) => p.waitForTimeout(s * 1000);
async function open(before) { const p = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); p.errors = []; p.outside = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('request', (r) => { if (!r.url().startsWith(URL_) && !/^(blob|data):/.test(r.url())) p.outside.push(r.url()); }); await before?.(p); await p.goto(URL_); return p; }
const p = await open();

for (const width of [1920, 1366, 1024, 768, 390, 320]) { await p.setViewportSize({ width, height: 850 }); await wait(p, 0.3); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`fits a ${width} px screen`, over <= 0, over > 0 ? `${over} px too wide` : ''); }
await p.setViewportSize({ width: 390, height: 850 }); await wait(p, 0.3);
check('chart labels do not run over each other on a phone', await p.evaluate(() => { const b = [...document.querySelectorAll('.row span')].map((e) => e.getBoundingClientRect()); return b.length && !b.some((x, i) => b.some((y, j) => j > i && x.left < y.right && y.left < x.right && x.top < y.bottom - 2 && y.top < x.bottom - 2)); }));
await p.setViewportSize({ width: 1366, height: 900 });

await click(p, '12× faster'); await wait(p, 8); check('Green Signal waits less at 8 AM', Number(await text(p, '#w-ai')) < Number(await text(p, '#w-timer')), `${await text(p, '#w-ai')} against ${await text(p, '#w-timer')}`);
await click(p, 'Pause'); await wait(p, 0.5); const t = await text(p, '#says-timer'); await wait(p, 6); check('Pause stops the clock', t === await text(p, '#says-timer')); await click(p, 'Continue');
await click(p, 'Send an ambulance'); await wait(p, 15); check('the ambulance crosses', /crossed in|let the ambulance through/.test(await text(p, '#amb-note')), await text(p, '#amb-note'));
await click(p, 'Break the camera'); await wait(p, 0.6); check('a broken camera is explained', /not working/.test(await text(p, '#says-ai'))); await click(p, 'Repair the camera');

await p.locator('#video').scrollIntoViewIfNeeded(); await p.waitForFunction(() => document.getElementById('speed-note').textContent, null, { timeout: 90000 });
for (const b of await p.locator('#road button').all()) { await b.click(); await wait(p, 5); check(`road: ${await b.textContent()}`, Number(await text(p, '#green')) >= 7, `${await text(p, '#seen')}, ${await text(p, '#green')} s`); }
await p.locator('#file').setInputFiles({ name: 'broken.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') }); await wait(p, 4); check('a file that is not a video gives a message', !/\d (car|motorbike|bus|truck|bicycle)/.test(await text(p, '#seen')), `still shows "${await text(p, '#seen')}"`);
check('no errors on the page', !p.errors.length, p.errors.join(' | ')); check('nothing is loaded from the internet', !p.outside.length, p.outside.join());

for (const file of ['green_signal_s_640.onnx', 'model.json']) { const q = await open((q) => q.route(`**/${file}`, (r) => r.fulfill({ status: 404, body: '' }))); await q.locator('#video').scrollIntoViewIfNeeded(); await wait(q, 6); check(`a message when ${file} is missing`, !/^Loading/.test(await text(q, '#seen')), await text(q, '#seen')); await q.close(); }
await browser.close(); console.log(bad ? `${bad} problems` : 'All good'); process.exitCode = bad ? 1 : 0;
