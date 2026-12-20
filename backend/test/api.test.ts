import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { buildApp } from '../src/app.ts';
import { hashPassword } from '../src/auth.ts';
import { Store, Vault, newId, now } from '../src/db.ts';
import type { EyeModel } from '../src/vision.ts';

const dir = mkdtempSync(join(tmpdir(), 'dd-test-'));
const db = new Store(null);
const vault = new Vault(randomBytes(32).toString('base64'));
// Stand-in for the real network, so the tests control each answer.
const answer = { refer: 0.1, quality: 0.9 };
const model: EyeModel = {
  info: { version: 'test', size: 128, referThreshold: 0.5, qualityThreshold: 0.4, clinicallyValidated: false, trainedOn: [], externalTest: '', validatedCameras: [], metrics: {}, sha256: '' },
  predict: async () => ({ ...answer, heatmap: new Float32Array(16).fill(1), heatmapSize: [4, 4] }),
};
const app = await buildApp({ db, vault, model, photoDir: dir, loginsPerMinute: 1000 });
const tokens: Record<string, string> = {};
const PASSWORD = 'a-long-test-password';

before(async () => {
  const password = await hashPassword(PASSWORD);
  let i = 0;
  for (const [key, role, district] of [['lhw', 'lhw', 'Matiari'], ['lhw2', 'lhw', 'Matiari'], ['tech', 'technician', 'Matiari'], ['doc', 'doctor', 'Matiari'], ['farDoc', 'doctor', 'Lahore'], ['admin', 'admin', 'Matiari']] as const) {
    const phone = `0300000000${i++}`;
    db.insert('users', { id: newId(), name: key, phone, password, role, district, created_at: now() });
    tokens[key] = (await app.inject({ method: 'POST', url: '/auth/login', payload: { phone, password: PASSWORD } })).json().token;
  }
});
after(async () => { await app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });

const call = async (who: string, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) => {
  const r = await app.inject({ method, url, headers: { authorization: `Bearer ${tokens[who]}` }, ...(payload && { payload }) });
  return { status: r.statusCode, body: r.headers['content-type']?.toString().includes('json') ? r.json() : r.rawPayload };
};
const person = { name: 'Test Person', phone: '03001234567', birthYear: new Date().getFullYear() - 55, sex: 'female', knownDiabetes: false, consentCare: true };
const addPatient = async (who = 'lhw', extra = {}) => (await call(who, 'POST', '/patients', { ...person, ...extra })).body;

/** A drawn retina: orange disc on black with fine lines, so it passes the simple photo checks. */
async function eye({ blur = 0, size = 800 } = {}) {
  const lines = Array.from({ length: 60 }, (_, i) => `<path d="M${size * 0.1} ${size * (0.1 + i * 0.0135)} L${size * 0.9} ${size * (0.12 + i * 0.013)}" stroke="#7a1f08" stroke-width="3"/>`).join('');
  const svg = `<svg width="${size * 1.3}" height="${size}"><rect width="100%" height="100%" fill="#000"/><g transform="translate(${size * 0.15})"><clipPath id="c"><circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.46}"/></clipPath><g clip-path="url(#c)"><rect width="${size}" height="${size}" fill="#d2691e"/>${lines}</g></g></svg>`;
  let s = sharp(Buffer.from(svg));
  if (blur) s = s.blur(blur);
  return s.jpeg().withExif({ IFD0: { Make: 'SecretCameraOwner' } }).toBuffer();
}
async function sendPhoto(who: string, patientId: string, file: Buffer, side = 'left') {
  const form = new FormData();
  for (const [k, v] of Object.entries({ eye: side, camera: 'Test camera', dilated: 'false' })) form.append(k, v);
  form.append('photo', new Blob([new Uint8Array(file)], { type: 'image/jpeg' }), 'eye.jpg');
  const request = new Request('http://x', { method: 'POST', body: form });
  const r = await app.inject({ method: 'POST', url: `/patients/${patientId}/eye-photos`, payload: Buffer.from(await request.arrayBuffer()),
    headers: { authorization: `Bearer ${tokens[who]}`, 'content-type': request.headers.get('content-type')! } });
  return { status: r.statusCode, body: r.json() };
}

test('sign-in is required and wrong passwords fail', async () => {
  assert.equal((await app.inject('/patients')).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '03000000000', password: 'wrong' } })).statusCode, 401);
  assert.equal((await call('lhw', 'GET', '/auth/me')).body.role, 'lhw');
});

test('consent is required, and names and phones are encrypted in the database', async () => {
  assert.equal((await call('lhw', 'POST', '/patients', { ...person, consentCare: false })).status, 400);
  const p = await addPatient();
  const raw = db.get('SELECT * FROM patients WHERE id = ?', p.id)!;
  assert.ok(!JSON.stringify(raw).includes('Test Person') && !JSON.stringify(raw).includes('03001234567'));
  assert.equal(p.name, 'Test Person');
});

test('people only see the patients they should', async () => {
  const p = await addPatient();
  assert.equal((await call('lhw', 'GET', `/patients/${p.id}`)).status, 200);
  assert.equal((await call('doc', 'GET', `/patients/${p.id}`)).status, 200);
  assert.equal((await call('lhw2', 'GET', `/patients/${p.id}`)).status, 404);
  assert.equal((await call('farDoc', 'GET', `/patients/${p.id}`)).status, 404);
  assert.equal((await call('admin', 'GET', `/patients/${p.id}`)).status, 403);
  assert.equal((await call('lhw', 'POST', '/users', {})).status, 403);
});

test('symptoms must be confirmed; an emergency opens a referral at the top of the list', async () => {
  const p = await addPatient(), p2 = await addPatient();
  assert.equal((await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: ['chest_pain'] })).status, 400);
  await call('lhw', 'POST', `/patients/${p2.id}/triage`, { symptoms: ['blurred_vision'], symptomsConfirmed: true });
  const t = (await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: ['chest_pain'], symptomsConfirmed: true })).body;
  assert.equal(t.urgency, 'emergency');
  assert.ok(t.referralId);
  const list = (await call('doc', 'GET', '/referrals')).body;
  assert.equal(list[0].urgency, 'emergency');
  assert.ok(list.some((r: any) => r.patientId === p2.id && r.urgency === 'soon'));
});

test('sending offline records twice stores them once, and one bad record does not block the rest', async () => {
  const pid = randomUUID(), tid = randomUUID();
  const items = [
    { type: 'patient', data: { ...person, id: pid } },
    { type: 'patient', data: { ...person, id: randomUUID(), consentCare: false } },
    { type: 'triage', patientId: pid, data: { id: tid, symptoms: ['foot_wound'], glucoseMgDl: 240, symptomsConfirmed: true } },
  ];
  const first = (await call('lhw', 'POST', '/sync', { items })).body.results;
  const second = (await call('lhw', 'POST', '/sync', { items })).body.results;
  assert.deepEqual(first.map((r: any) => r.ok), [true, false, true]);
  assert.deepEqual(second, first);
  assert.equal(db.get('SELECT COUNT(*) n FROM patients WHERE id = ?', pid)!.n, 1);
  assert.equal(db.get('SELECT COUNT(*) n FROM referrals WHERE patient_id = ?', pid)!.n, 1);
  assert.equal((await call('lhw2', 'POST', '/sync', { items: [items[0]] })).body.results[0].ok, false);
});

test('a clear photo gets a result that still waits for a doctor', async () => {
  Object.assign(answer, { refer: 0.1, quality: 0.9 });
  const p = await addPatient();
  assert.equal((await sendPhoto('lhw', p.id, await eye())).status, 403);
  const r = await sendPhoto('tech', p.id, await eye());
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.outcome, 'no_refer');
  assert.equal(r.body.needsReview, true);
  assert.ok((await call('doc', 'GET', '/eye-photos/to-review')).body.some((e: any) => e.id === r.body.id));
});

test('two bad photos of the same eye lead to a referral, never to "healthy"', async () => {
  const p = await addPatient(), bad = await eye({ blur: 25 });
  const a = await sendPhoto('tech', p.id, bad);
  assert.equal(a.body.outcome, 'retake');
  assert.equal(a.body.referScore, null);
  assert.equal((await sendPhoto('tech', p.id, bad, 'right')).body.outcome, 'retake');
  // The same file sent again after a lost connection is the same attempt. A new photo is the second one.
  assert.equal((await sendPhoto('tech', p.id, bad)).body.id, a.body.id);
  assert.equal((await sendPhoto('tech', p.id, await eye({ blur: 30 }))).body.outcome, 'refer_unreadable');
  assert.equal((await call('doc', 'GET', `/patients/${p.id}`)).body.referrals.length, 1);
});

test('the AI quality check can also ask for a retake', async () => {
  Object.assign(answer, { refer: 0.1, quality: 0.1 });
  const p = await addPatient();
  assert.equal((await sendPhoto('tech', p.id, await eye())).body.outcome, 'retake');
});

test('refer: heatmap, encrypted file without hidden camera details, and a doctor can cancel it', async () => {
  Object.assign(answer, { refer: 0.9, quality: 0.9 });
  const p = await addPatient(), r = (await sendPhoto('tech', p.id, await eye())).body;
  assert.equal(r.outcome, 'refer');
  assert.ok(r.hasHeatmap);
  const heat = (await call('doc', 'GET', `/eye-photos/${r.id}/heatmap`)).body;
  assert.equal((await sharp(heat).metadata()).width, 128);
  const image = (await call('doc', 'GET', `/eye-photos/${r.id}/image`)).body as Buffer;
  assert.ok(!image.includes('SecretCameraOwner'));
  assert.equal((await call('farDoc', 'GET', `/eye-photos/${r.id}/image`)).status, 404);
  for (const f of readdirSync(dir)) assert.notEqual(readFileSync(join(dir, f)).readUInt16BE(0), 0xffd8, 'photo is stored unencrypted');
  assert.equal((await call('doc', 'POST', `/eye-photos/${r.id}/review`, { decision: 'no_refer' })).body.doctorDecision, 'no_refer');
  assert.equal((await call('doc', 'GET', `/patients/${p.id}`)).body.canCancelReferral, (await call('doc', 'GET', `/patients/${p.id}`)).body.referrals[0].id);
});

test('files that are not photos are rejected', async () => {
  const p = await addPatient();
  assert.equal((await sendPhoto('tech', p.id, Buffer.from('not a photo'))).status, 415);
});

test('booking, reminders, arrival and results', async () => {
  const p = await addPatient('lhw', { sex: 'male' });
  const { referralId: id } = (await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: [], glucoseMgDl: 310, symptomsConfirmed: true })).body;
  db.run('UPDATE reminders SET due_at = ? WHERE referral_id = ?', '2020-01-01T00:00:00.000Z', id);
  const due = (await call('lhw', 'GET', '/reminders')).body.find((m: any) => m.referralId === id);
  assert.equal(due.kind, 'book_visit');
  assert.equal(due.phone, person.phone);
  assert.equal((await call('lhw', 'POST', `/referrals/${id}/book`, { appointmentAt: '2020-01-01T09:00:00Z', place: 'DHQ' })).status, 400);
  const booked = (await call('lhw', 'POST', `/referrals/${id}/book`, { appointmentAt: new Date(Date.now() + 3 * 864e5).toISOString(), place: 'DHQ Hospital' })).body;
  assert.equal(booked.status, 'booked');
  assert.ok(!(await call('lhw', 'GET', '/reminders')).body.some((m: any) => m.referralId === id));
  const before = (await call('admin', 'GET', '/metrics')).body.referrals.male;
  assert.equal((await call('doc', 'POST', `/referrals/${id}/close`, { seen: false })).status, 400, 'a reason is required');
  assert.equal((await call('doc', 'POST', `/referrals/${id}/close`, { seen: true })).body.status, 'seen');
  assert.equal((await call('doc', 'POST', `/referrals/${id}/close`, { seen: true })).status, 409);
  const later = (await call('admin', 'GET', '/metrics')).body.referrals.male;
  assert.equal(later.seen, before.seen + 1);
  assert.equal(later.arrivalRate, later.seen / later.referred);
});

test('without a model, a photo waits for a doctor and no AI result is shown', async () => {
  const plain = await buildApp({ db, vault, model: null, photoDir: dir });
  const p = await addPatient();
  const form = new FormData();
  for (const [k, v] of Object.entries({ eye: 'left', camera: 'c', dilated: 'false' })) form.append(k, v);
  form.append('photo', new Blob([new Uint8Array(await eye())]), 'eye.jpg');
  const q = new Request('http://x', { method: 'POST', body: form });
  const r = await plain.inject({ method: 'POST', url: `/patients/${p.id}/eye-photos`, payload: Buffer.from(await q.arrayBuffer()), headers: { authorization: `Bearer ${tokens.tech}`, 'content-type': q.headers.get('content-type')! } });
  assert.equal(r.json().outcome, 'pending_review');
  assert.equal(r.json().referScore, null);
  await plain.close();
});

test('disabling an account signs it out', async () => {
  const id = db.get("SELECT id FROM users WHERE name = 'lhw2'")!.id;
  assert.equal((await call('admin', 'PATCH', `/users/${id}`, { active: false })).status, 200);
  assert.equal((await call('lhw2', 'GET', '/auth/me')).status, 401);
});

// Each test below is for a bug found during quality checks.
test('clearing one eye keeps the referral; after both are clear the doctor is asked before it is cancelled', async () => {
  Object.assign(answer, { refer: 0.9, quality: 0.9 });
  const p = await addPatient(), left = (await sendPhoto('tech', p.id, await eye())).body, right = (await sendPhoto('tech', p.id, await eye(), 'right')).body;
  const status = async () => (await call('doc', 'GET', `/patients/${p.id}`)).body.referrals[0].status;
  const review = async (id: string, decision: string) => (await call('doc', 'POST', `/eye-photos/${id}/review`, { decision })).body.canCancelReferral;
  assert.equal(await review(left.id, 'no_refer'), null);
  const { id } = (await call('doc', 'GET', `/patients/${p.id}`)).body.referrals[0];
  assert.equal((await call('doc', 'POST', `/referrals/${id}/cancel`)).status, 409);
  assert.equal(await review(right.id, 'no_refer'), id);
  assert.equal(await status(), 'open');
  assert.equal((await call('lhw', 'POST', `/referrals/${id}/cancel`)).status, 403);
  assert.equal((await call('doc', 'POST', `/referrals/${id}/cancel`)).body.status, 'cancelled');
});

test('clearing the photos does not cancel a referral that also has another reason', async () => {
  Object.assign(answer, { refer: 0.9, quality: 0.9 });
  const p = await addPatient(), photo = (await sendPhoto('tech', p.id, await eye())).body;
  const t = await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: ['foot_wound'], symptomsConfirmed: true });
  assert.ok(t.body.referralId);
  await call('doc', 'POST', `/eye-photos/${photo.id}/review`, { decision: 'no_refer' });
  assert.equal((await call('doc', 'GET', `/patients/${p.id}`)).body.referrals[0].status, 'open');
});

test('a new emergency reopens a referral that was booked for a later day', async () => {
  const p = await addPatient();
  const first = (await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: ['blurred_vision'], symptomsConfirmed: true })).body;
  const booked = await call('lhw', 'POST', `/referrals/${first.referralId}/book`, { place: 'District hospital', appointmentAt: new Date(Date.now() + 20 * 864e5).toISOString() });
  assert.equal(booked.status, 200);
  await call('lhw', 'POST', `/patients/${p.id}/triage`, { symptoms: ['chest_pain'], symptomsConfirmed: true });
  const [r] = (await call('lhw', 'GET', `/patients/${p.id}`)).body.referrals;
  assert.deepEqual([r.urgency, r.status, r.appointmentAt], ['emergency', 'open', null]);
});

test('damaged photos get a clear message, not a server error', async () => {
  const p = await addPatient(), good = await eye();
  assert.equal((await sendPhoto('tech', p.id, good.subarray(0, good.length >> 1))).status, 422);
  assert.equal((await sendPhoto('tech', p.id, Buffer.alloc(0))).status, 415);
});

test('long lists can be read page by page', async () => {
  const page = async (offset: number) => (await call('lhw', 'GET', `/patients?limit=2&offset=${offset}`)).body.map((p: any) => p.id);
  const seen = [...await page(0), ...await page(2), ...await page(4)];
  const all = (await call('lhw', 'GET', '/patients')).body.map((p: any) => p.id);
  assert.ok(all.length >= 6);
  assert.deepEqual(seen, all.slice(0, 6));
});

test('password change signs out every device, and an admin cannot disable themselves', async () => {
  const me = (await call('admin', 'GET', '/auth/me')).body;
  assert.equal((await call('admin', 'PATCH', `/users/${me.id}`, { active: false })).status, 409);
  assert.equal((await call('admin', 'POST', '/auth/password', { oldPassword: 'wrong', newPassword: 'another-long-one' })).status, 403);
  assert.equal((await call('admin', 'POST', '/auth/password', { oldPassword: PASSWORD, newPassword: 'another-long-one' })).status, 200);
  assert.equal((await call('admin', 'GET', '/auth/me')).status, 401);
});

test('an account is locked for a while after ten wrong passwords, from any address', async () => {
  const attempt = async (password: string, i: number) => (await app.inject({ method: 'POST', url: '/auth/login', remoteAddress: `10.0.0.${i}`, payload: { phone: '03000000004', password } })).statusCode;
  for (let i = 0; i < 10; i++) assert.equal(await attempt('wrong', i), 401);
  assert.equal(await attempt(PASSWORD, 99), 429);
});

test('emergency: alert, supervisor takes over, old booking is reported to the hospital, arrival ends it', async () => {
  const p = await addPatient(), path = `/patients/${p.id}/triage`;
  const { referralId } = (await call('lhw', 'POST', path, { symptoms: ['numb_feet'], symptomsConfirmed: true })).body;
  await call('lhw', 'POST', `/referrals/${referralId}/book`, { place: 'District hospital', appointmentAt: new Date(Date.now() + 20 * 864e5).toISOString() });
  await call('lhw', 'POST', path, { symptoms: ['repeated_vomiting'], checks: { cannot_keep_water: true }, symptomsConfirmed: true });
  const mine = async (who: string) => (await call(who, 'GET', '/alerts')).body.find((a: any) => a.id === referralId);
  const step = (who: string, s: string) => call(who, 'POST', `/referrals/${referralId}/progress`, { step: s });
  assert.equal((await mine('doc')).overdue, false);
  assert.equal((await mine('doc')).replacedBooking.place, 'District hospital');
  assert.equal(await mine('farDoc'), undefined);
  assert.equal((await call('lhw', 'POST', `/referrals/${referralId}/book`, { place: 'x', appointmentAt: new Date(Date.now() + 864e5).toISOString() })).status, 409);
  db.run('UPDATE referrals SET urgent_at = ? WHERE id = ?', new Date(Date.now() - 61 * 60_000).toISOString(), referralId);
  assert.equal((await mine('doc')).overdue, true);
  assert.equal((await step('lhw', 'handled')).status, 403);
  assert.ok((await step('doc', 'handled')).body.handledAt);
  assert.ok((await step('lhw', 'hospital_told')).body.replacedBooking.hospitalToldAt);
  await call('lhw', 'POST', `/referrals/${referralId}/close`, { seen: true });
  assert.equal(await mine('doc'), undefined);
});

test('offline records keep their real time, and emergency steps sync by triage id and can be repeated', async () => {
  const patientId = randomUUID(), triageId = randomUUID(), at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const items: any[] = [
    { type: 'patient', data: { ...person, id: patientId, recordedAt: at(95) } },
    { type: 'triage', patientId, data: { id: triageId, symptoms: ['chest_pain'], symptomsConfirmed: true, recordedAt: at(90) } },
    { type: 'step', data: { id: randomUUID(), step: 'on_the_way', triageId, at: at(80) } },
  ];
  const sync = async (who: string, list: any[]) => (await call(who, 'POST', '/sync', { items: list })).body.results;
  assert.ok((await sync('lhw', items)).every((r: any) => r.ok));
  const mine = async () => (await call('doc', 'GET', '/alerts')).body.find((a: any) => a.patientId === patientId);
  const alert = await mine();
  assert.ok(alert.overdue && alert.minutesWaiting >= 89 && alert.onTheWayAt, 'a late emergency must reach the supervisor at once');
  assert.equal((await sync('tech', [{ type: 'step', data: { id: randomUUID(), step: 'arrived', triageId, at: at(1) } }]))[0].ok, false, 'another worker cannot use this triage');
  const arrived = { type: 'step', data: { id: randomUUID(), step: 'arrived', triageId, at: at(30) } };
  for (let i = 0; i < 2; i++) assert.ok((await sync('lhw', [...items, arrived])).every((r: any) => r.ok));
  assert.equal(await mine(), undefined);
  assert.equal((await call('lhw', 'GET', `/patients/${patientId}`)).body.triages.length, 1);
  const future = randomUUID();
  await sync('lhw', [{ type: 'patient', data: { ...person, id: future, recordedAt: '2099-01-01T00:00:00Z' } }]);
  assert.ok(Date.parse((await call('lhw', 'GET', `/patients/${future}`)).body.createdAt) <= Date.now());
});
