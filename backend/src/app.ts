import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { extname, join } from 'node:path';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import { type User, allow, checkPassword, hashPassword, login, logout } from './auth.ts';
import { HttpError, PatientBody, TriageBody, createPatient, createTriage, getPatient, happenedAt, openReferral, remind, scope, showPatient } from './care.ts';
import { type Row, type Store, type Vault, newId, now } from './db.ts';
import { findSymptoms } from './symptoms.ts';
import { CLINICALLY_APPROVED, RULES_VERSION } from './triage.ts';
import { type EyeModel, drawHeatmap, preparePhoto } from './vision.ts';

export interface Config {
  db: Store; vault: Vault; model: EyeModel | null; photoDir: string;
  webDir?: string; corsOrigins?: string[]; logger?: boolean; loginsPerMinute?: number;
}

const NOTICE = 'Screening support only. This is not a diagnosis.';
const REVIEW_SAMPLE = 0.1; // Share of "no_refer" results a doctor also checks, once the model is validated.
const HOUR = 36e5;
const ARRIVAL_LIMIT_MINUTES = 60; // An emergency with no confirmed arrival after this goes to the supervisor. Needs clinical approval.
const Id = z.object({ id: z.uuid() });
const Page = z.object({ limit: z.coerce.number().int().min(1).max(200).default(200), offset: z.coerce.number().int().min(0).default(0) });

const showPhoto = (r: Row) => ({
  id: r.id, patientId: r.patient_id, eye: r.eye, camera: r.camera, dilated: !!r.dilated, outcome: r.outcome, reason: r.reason,
  needsReview: !!r.needs_review && !r.reviewed_at, referScore: r.refer_score, qualityScore: r.quality_score, modelVersion: r.model_version,
  hasHeatmap: !!r.heatmap_file, doctorDecision: r.doctor_decision, doctorNote: r.doctor_note, reviewedAt: r.reviewed_at, createdAt: r.created_at, notice: NOTICE,
});
const showReferral = (r: Row) => ({
  id: r.id, patientId: r.patient_id, patientCode: r.code, source: r.source, urgency: r.urgency, reason: r.reason, status: r.status,
  appointmentAt: r.appointment_at, place: r.place, barrier: r.barrier, outcomeNote: r.outcome_note, seenAt: r.seen_at, createdAt: r.created_at,
  urgentAt: r.urgent_at, onTheWayAt: r.on_the_way_at, handledAt: r.handled_at,
  // A booking replaced by an emergency. Someone must tell the hospital.
  replacedBooking: r.old_appointment_at ? { appointmentAt: r.old_appointment_at, place: r.old_place, hospitalToldAt: r.hospital_told_at } : null,
});

export async function buildApp({ db, vault, model, photoDir, webDir, corsOrigins = [], logger = false, loginsPerMinute = 10 }: Config) {
  mkdirSync(photoDir, { recursive: true });
  // Request bodies are never logged, because they contain patient details.
  const app = Fastify({ logger: logger && { redact: ['req.headers.authorization'] }, bodyLimit: 1_000_000 });
  await app.register(cors, { origin: corsOrigins, methods: ['GET', 'POST', 'PATCH'], exposedHeaders: ['X-Total-Count'] });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: 15_000_000, files: 1, fields: 5 } });

  app.setErrorHandler((e: Error & { statusCode?: number }, req, reply) => {
    if (e instanceof z.ZodError)
      return reply.code(400).send({ error: 'Please check the form.', fields: e.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) });
    const status = e.statusCode ?? 500;
    if (status >= 500) req.log.error(e);
    return reply.code(status).send({ error: status >= 500 ? 'Something went wrong on the server.' : e.message });
  });

  const anyone = { preHandler: allow(db) };
  const field = { preHandler: allow(db, 'lhw', 'technician') };
  const photographer = { preHandler: allow(db, 'technician', 'doctor') };
  const care = { preHandler: allow(db, 'lhw', 'technician', 'doctor') };
  const doctor = { preHandler: allow(db, 'doctor') };
  const admin = { preHandler: allow(db, 'admin') };

  app.get('/health', async () => ({ ok: true, eyeModel: model?.info.version ?? null, rules: RULES_VERSION, rulesClinicallyApproved: CLINICALLY_APPROVED }));

  // ---- Accounts
  app.post('/auth/login', { config: { rateLimit: { max: loginsPerMinute, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = z.object({ phone: z.string().max(20), password: z.string().max(200) }).parse(req.body);
    const result = await login(db, b.phone, b.password);
    if (result === 'locked') return reply.code(429).send({ error: 'Too many wrong passwords. Please try again in 15 minutes.' });
    return result ?? reply.code(401).send({ error: 'Wrong phone number or password.' });
  });
  app.post('/auth/logout', anyone, async (req) => { logout(db, req); return { ok: true }; });
  app.post('/auth/password', anyone, async (req) => {
    const b = z.strictObject({ oldPassword: z.string().max(200), newPassword: z.string().min(10).max(200) }).parse(req.body);
    const u = db.get('SELECT password FROM users WHERE id = ?', req.user.id)!;
    if (!(await checkPassword(b.oldPassword, u.password))) throw new HttpError(403, 'The old password is wrong.');
    db.run('UPDATE users SET password = ? WHERE id = ?', await hashPassword(b.newPassword), req.user.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', req.user.id); // Signs out every device, including a stolen phone.
    db.audit(req.user.id, 'password_changed');
    return { ok: true, signInAgain: true };
  });
  app.get('/auth/me', anyone, async (req) => req.user);
  app.post('/users', admin, async (req, reply) => {
    const b = z.strictObject({
      name: z.string().min(1).max(120), phone: z.string().regex(/^\+?\d{10,14}$/), password: z.string().min(10).max(200),
      role: z.enum(['lhw', 'technician', 'doctor', 'admin']), district: z.string().min(1).max(80),
    }).parse(req.body);
    if (db.get('SELECT 1 FROM users WHERE phone = ?', b.phone)) throw new HttpError(409, 'This phone number already has an account.');
    const id = newId();
    db.insert('users', { ...b, id, password: await hashPassword(b.password), created_at: now() });
    db.audit(req.user.id, 'user_created', id);
    return reply.code(201).send({ id });
  });
  app.patch('/users/:id', admin, async (req) => {
    const { id } = Id.parse(req.params), { active } = z.strictObject({ active: z.boolean() }).parse(req.body);
    if (!active && id === req.user.id) throw new HttpError(409, 'You cannot disable your own account.');
    if (!db.run('UPDATE users SET active = ? WHERE id = ?', active ? 1 : 0, id).changes) throw new HttpError(404, 'User not found.');
    if (!active) db.run('DELETE FROM sessions WHERE user_id = ?', id);
    db.audit(req.user.id, active ? 'user_enabled' : 'user_disabled', id);
    return { ok: true };
  });

  /**
   * The referral a doctor may cancel, if any. Photos must be its only reason, and a doctor must have cleared every flagged
   * or waiting photo of both eyes. The server never cancels by itself: the doctor is asked first.
   */
  const cancellable = (patientId: string): string | null => db.get(`SELECT r.id FROM referrals r
    WHERE r.patient_id = ? AND r.status IN ('open','booked') AND r.photo_only = 1
      AND EXISTS (SELECT 1 FROM eye_photos e WHERE e.patient_id = r.patient_id AND e.doctor_decision = 'no_refer')
      AND NOT EXISTS (SELECT 1 FROM eye_photos e WHERE e.patient_id = r.patient_id
        AND (e.outcome IN ('refer','refer_unreadable') OR e.needs_review = 1 OR e.doctor_decision IS NOT NULL) AND e.doctor_decision IS NOT 'no_refer'
        AND NOT (e.doctor_decision IS 'retake' AND EXISTS (SELECT 1 FROM eye_photos n WHERE n.patient_id = e.patient_id AND n.eye = e.eye AND n.rowid > e.rowid AND n.doctor_decision = 'no_refer')))`, patientId)?.id ?? null;

  // ---- Patients and triage
  app.post('/patients', field, async (req, reply) => {
    const b = PatientBody.parse(req.body);
    return reply.code(201).send(showPatient(db.tx(() => createPatient(db, vault, req.user, b)), vault));
  });
  app.get('/patients', care, async (req, reply) => {
    const { limit, offset, code } = Page.extend({ code: z.string().max(12).default('') }).parse(req.query), [where, v] = scope(req.user);
    const from = `FROM patients p WHERE ${where} AND (? = '' OR p.code = upper(?))`;
    reply.header('X-Total-Count', db.get(`SELECT COUNT(*) n ${from}`, v, code, code)!.n);
    return db.all(`SELECT p.* ${from} ORDER BY p.created_at DESC, p.id LIMIT ? OFFSET ?`, v, code, code, limit, offset).map((p) => showPatient(p, vault));
  });
  app.get('/patients/:id', care, async (req) => {
    const p = getPatient(db, req.user, Id.parse(req.params).id);
    db.audit(req.user.id, 'patient_viewed', p.id);
    return {
      ...showPatient(p, vault),
      triages: db.all('SELECT * FROM triages WHERE patient_id = ? ORDER BY created_at DESC', p.id)
        .map((t) => ({ id: t.id, createdAt: t.created_at, input: JSON.parse(t.input), ...JSON.parse(t.result) })),
      eyePhotos: db.all('SELECT * FROM eye_photos WHERE patient_id = ? ORDER BY created_at DESC', p.id).map(showPhoto),
      canCancelReferral: cancellable(p.id),
      referrals: db.all('SELECT * FROM referrals WHERE patient_id = ? ORDER BY created_at DESC', p.id).map((r) => showReferral({ ...r, code: p.code })),
    };
  });
  app.post('/patients/:id/triage', field, async (req, reply) => {
    const { id } = Id.parse(req.params), b = TriageBody.parse(req.body);
    return reply.code(201).send(db.tx(() => createTriage(db, req.user, id, b)));
  });
  app.post('/voice/symptoms', care, async (req) => {
    const { transcript } = z.strictObject({ transcript: z.string().min(1).max(2000) }).parse(req.body);
    return { suggestions: findSymptoms(transcript), needsConfirmation: true };
  });

  // Receives records saved offline. Each item succeeds or fails alone, and sending the same item twice is safe.
  const SyncBody = z.object({
    items: z.array(z.object({ type: z.enum(['patient', 'triage', 'step']), patientId: z.uuid().optional(), data: z.looseObject({ id: z.uuid() }) })).max(200),
  });
  // A step in an emergency, saved offline. The phone may know only the triage, because the server makes the referral.
  const StepBody = z.object({
    id: z.uuid(), step: z.enum(['on_the_way', 'arrived', 'hospital_told']), at: z.iso.datetime({ offset: true }),
    referralId: z.uuid().optional(), triageId: z.uuid().optional(),
  });
  const saveStep = (u: User, data: unknown) => {
    const b = StepBody.parse(data);
    const id = b.referralId ?? db.get('SELECT referral_id FROM triages WHERE id = ? AND created_by = ?', b.triageId ?? '', u.id)?.referral_id;
    const r = getReferral(u, { id });
    if (r.status === 'open' || r.status === 'booked') takeStep(u, r, b.step, happenedAt(b.at)); // Otherwise it is already finished.
  };
  app.post('/sync', field, async (req) => ({
    results: SyncBody.parse(req.body).items.map((item) => {
      const id = item.data.id;
      try {
        if (item.type === 'patient') return { id, ok: true, code: db.tx(() => createPatient(db, vault, req.user, PatientBody.parse(item.data))).code as string };
        if (item.type === 'step') { db.tx(() => saveStep(req.user, item.data)); return { id, ok: true }; }
        return { ok: true, ...db.tx(() => createTriage(db, req.user, item.patientId ?? '', TriageBody.parse(item.data))), id };
      } catch (e) {
        if (e instanceof z.ZodError) return { id, ok: false, retry: false, error: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
        if (e instanceof HttpError) return { id, ok: false, retry: false, error: e.message };
        req.log.error(e);
        return { id, ok: false, retry: true, error: 'Server error. Please send it again.' };
      }
    }),
  }));

  // ---- Eye photos
  app.get('/model', anyone, async () => model?.info ?? { installed: false });
  app.post('/patients/:id/eye-photos', photographer, async (req, reply) => {
    const p = getPatient(db, req.user, Id.parse(req.params).id);
    const part = await req.file();
    if (!part) throw new HttpError(400, 'Please attach a photo.');
    const file = await part.toBuffer();
    const value = (k: string) => (part.fields[k] as { value?: unknown } | undefined)?.value;
    const b = z.object({ eye: z.enum(['left', 'right']), camera: z.string().trim().min(1).max(80), dilated: z.enum(['true', 'false']) })
      .parse({ eye: value('eye'), camera: value('camera'), dilated: value('dilated') });
    if (part.file.truncated) throw new HttpError(413, 'The photo is larger than 15 MB.');
    const hash = createHash('sha256').update(file).digest('hex');
    // The same file sent again, for example after a lost connection, is not a new attempt.
    const same = db.get('SELECT * FROM eye_photos WHERE patient_id = ? AND eye = ? AND file_hash = ?', p.id, b.eye, hash);
    if (same) return showPhoto(same);
    const format = file.length ? await sharp(file).metadata().then((m) => m.format, () => null) : null;
    if (format !== 'jpeg' && format !== 'png') throw new HttpError(415, 'Use a JPG or PNG photo.');

    // Re-encoding removes hidden details such as GPS location.
    const [photo, clean] = await Promise.all([preparePhoto(file, model?.info.size ?? 512), sharp(file).rotate().jpeg({ quality: 92 }).toBuffer()])
      .catch(() => { throw new HttpError(422, 'This photo is damaged or too large to open. Please take it again.'); });
    const ai = photo.problem || !model ? null : await model.predict(photo.rgb);
    const id = newId();
    writeFileSync(join(photoDir, id), vault.seal(clean));
    const heat = ai && ai.quality >= model!.info.qualityThreshold ? `${id}.heat` : null;
    if (heat) writeFileSync(join(photoDir, heat), vault.seal(await drawHeatmap(photo, ai!)));

    const row = db.tx(() => {
      let outcome = 'no_refer', reason = 'No sign of disease that needs a referral was found.';
      if (photo.problem) { outcome = 'retake'; reason = photo.problem; }
      else if (!ai) { outcome = 'pending_review'; reason = 'No AI model is installed. A doctor must read this photo.'; }
      else if (ai.quality < model!.info.qualityThreshold) { outcome = 'retake'; reason = 'The photo is not clear enough to read.'; }
      else if (ai.refer >= model!.info.referThreshold) { outcome = 'refer'; reason = 'Possible diabetic eye disease. An eye doctor should examine this person.'; }
      if (outcome === 'retake') {
        const last = db.get('SELECT outcome FROM eye_photos WHERE patient_id = ? AND eye = ? ORDER BY rowid DESC LIMIT 1', p.id, b.eye);
        if (last?.outcome === 'retake') { outcome = 'refer_unreadable'; reason = 'Two photos could not be read. An eye doctor should examine this person.'; }
      }
      // Until a model is clinically validated on this exact camera, a doctor checks every result.
      const trusted = model?.info.clinicallyValidated && model.info.validatedCameras.includes(b.camera);
      const review = outcome !== 'retake' && (outcome !== 'no_refer' || !trusted || Math.random() < REVIEW_SAMPLE);
      db.insert('eye_photos', {
        id, patient_id: p.id, eye: b.eye, camera: b.camera, dilated: b.dilated === 'true' ? 1 : 0, file: id, file_hash: hash, heatmap_file: heat, outcome, reason,
        needs_review: review ? 1 : 0, refer_score: ai?.refer ?? null, quality_score: ai?.quality ?? null, model_version: ai ? model!.info.version : null,
        created_by: req.user.id, created_at: now(),
      });
      if (outcome === 'refer' || outcome === 'refer_unreadable') openReferral(db, req.user, p.id, 'eye_photo', id, 'soon', reason);
      db.audit(req.user.id, 'eye_photo_added', id);
      return db.get('SELECT * FROM eye_photos WHERE id = ?', id)!;
    });
    return reply.code(201).send(showPhoto(row));
  });

  const photoFor = (user: User, params: unknown): Row => {
    const row = db.get('SELECT * FROM eye_photos WHERE id = ?', Id.parse(params).id);
    if (!row) throw new HttpError(404, 'Photo not found.');
    getPatient(db, user, row.patient_id);
    return row;
  };
  for (const [path, column] of [['image', 'file'], ['heatmap', 'heatmap_file']] as const)
    app.get(`/eye-photos/:id/${path}`, photographer, async (req, reply) => {
      const row = photoFor(req.user, req.params);
      if (!row[column]) throw new HttpError(404, 'There is no heatmap for this photo.');
      db.audit(req.user.id, `eye_${path}_viewed`, row.id);
      return reply.type('image/jpeg').header('Cache-Control', 'no-store').send(vault.open(readFileSync(join(photoDir, row[column]))));
    });
  app.get('/eye-photos/to-review', doctor, async (req) =>
    db.all(`SELECT e.* FROM eye_photos e JOIN patients p ON p.id = e.patient_id WHERE e.needs_review = 1 AND e.reviewed_at IS NULL AND p.district = ?
      ORDER BY (e.outcome IN ('refer','refer_unreadable')) DESC, e.created_at LIMIT 100`, req.user.district).map(showPhoto));
  app.post('/eye-photos/:id/review', doctor, async (req) => {
    const b = z.strictObject({
      decision: z.enum(['refer', 'no_refer', 'retake']), note: z.string().max(1000).optional(), urgency: z.enum(['urgent', 'soon']).default('soon'),
    }).parse(req.body);
    const row = photoFor(req.user, req.params);
    db.tx(() => {
      db.run('UPDATE eye_photos SET doctor_decision = ?, doctor_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?', b.decision, b.note ?? null, req.user.id, now(), row.id);
      if (b.decision === 'refer')
        openReferral(db, req.user, row.patient_id, 'doctor', row.id, b.urgency, 'An eye doctor reviewed the photo and advised an examination.');
      db.audit(req.user.id, `eye_photo_reviewed_${b.decision}`, row.id);
    });
    return { ...showPhoto(db.get('SELECT * FROM eye_photos WHERE id = ?', row.id)!), canCancelReferral: cancellable(row.patient_id) };
  });

  // ---- Referrals: the job is not finished until the patient has been seen
  const getReferral = (u: User, params: unknown): Row => {
    const [where, v] = scope(u);
    const r = db.get(`SELECT r.*, p.code FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE r.id = ? AND ${where}`, Id.parse(params).id, v);
    if (!r) throw new HttpError(404, 'Referral not found.');
    return r;
  };
  const getActive = (u: User, params: unknown): Row => {
    const r = getReferral(u, params);
    if (r.status !== 'open' && r.status !== 'booked') throw new HttpError(409, 'This referral is already closed.');
    return r;
  };
  const clearReminders = (u: User, referralId: string, note: string) =>
    db.run('UPDATE reminders SET done_at = ?, done_by = ?, note = ? WHERE referral_id = ? AND done_at IS NULL', now(), u.id, note, referralId);

  const takeStep = (u: User, r: Row, step: 'on_the_way' | 'arrived' | 'hospital_told' | 'handled', at: string) => {
    if (step === 'arrived') {
      db.run("UPDATE referrals SET status = 'seen', seen_at = ?, updated_at = ? WHERE id = ?", at, now(), r.id);
      clearReminders(u, r.id, 'Referral closed');
    } else if (step === 'handled') db.run('UPDATE referrals SET handled_by = ?, handled_at = ?, updated_at = ? WHERE id = ?', u.id, at, now(), r.id);
    else db.run(`UPDATE referrals SET ${step === 'on_the_way' ? 'on_the_way_at' : 'hospital_told_at'} = ?, updated_at = ? WHERE id = ?`, at, now(), r.id);
    db.audit(u.id, `referral_${step}`, r.id);
  };

  app.get('/referrals', care, async (req, reply) => {
    const { status, limit, offset } = Page.extend({ status: z.enum(['active', 'all']).default('active') }).parse(req.query), [where, v] = scope(req.user);
    const from = `FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE ${where} ${status === 'active' ? "AND r.status IN ('open','booked')" : ''}`;
    reply.header('X-Total-Count', db.get(`SELECT COUNT(*) n ${from}`, v)!.n);
    return db.all(`SELECT r.*, p.code ${from}
      ORDER BY CASE r.urgency WHEN 'emergency' THEN 0 WHEN 'urgent' THEN 1 WHEN 'soon' THEN 2 ELSE 3 END, r.created_at, r.id LIMIT ? OFFSET ?`, v, limit, offset).map(showReferral);
  });
  app.post('/referrals/:id/book', care, async (req) => {
    const b = z.strictObject({ appointmentAt: z.iso.datetime({ offset: true }), place: z.string().min(1).max(200) }).parse(req.body);
    const r = getActive(req.user, req.params), at = Date.parse(b.appointmentAt);
    if (r.urgency === 'emergency') throw new HttpError(409, 'An emergency cannot wait for an appointment. Send the patient to hospital now.');
    if (at < Date.now()) throw new HttpError(400, 'The appointment must be in the future.');
    db.tx(() => {
      db.run("UPDATE referrals SET status = 'booked', appointment_at = ?, place = ?, updated_at = ? WHERE id = ?", new Date(at).toISOString(), b.place, now(), r.id);
      clearReminders(req.user, r.id, 'Replaced by booking');
      remind(db, r.id, 'call_patient', Math.max(Date.now(), at - 24 * HOUR));
      remind(db, r.id, 'check_arrival', at + 24 * HOUR);
      db.audit(req.user.id, 'referral_booked', r.id);
    });
    return showReferral(getReferral(req.user, req.params));
  });
  app.post('/referrals/:id/close', care, async (req) => {
    const note = z.string().max(1000).optional();
    const b = z.discriminatedUnion('seen', [
      z.strictObject({ seen: z.literal(true), note }),
      z.strictObject({ seen: z.literal(false), barrier: z.enum(['cost', 'transport', 'family_permission', 'long_wait', 'no_trust', 'moved_away', 'refused', 'other']), note }),
    ]).parse(req.body);
    const r = getActive(req.user, req.params);
    db.tx(() => {
      db.run('UPDATE referrals SET status = ?, seen_at = ?, barrier = ?, outcome_note = ?, updated_at = ? WHERE id = ?',
        b.seen ? 'seen' : 'closed_not_seen', b.seen ? now() : null, b.seen ? null : b.barrier, b.note ?? null, now(), r.id);
      clearReminders(req.user, r.id, 'Referral closed');
      db.audit(req.user.id, b.seen ? 'referral_seen' : 'referral_closed_not_seen', r.id);
    });
    return showReferral(getReferral(req.user, req.params));
  });

  app.post('/referrals/:id/cancel', doctor, async (req) => {
    const r = getActive(req.user, req.params);
    if (cancellable(r.patient_id) !== r.id) throw new HttpError(409, 'This referral cannot be cancelled. Every flagged photo of both eyes must be cleared first, and there must be no other reason for the visit.');
    db.tx(() => {
      db.run("UPDATE referrals SET status = 'cancelled', outcome_note = 'Doctor reviewed the photos: no referral needed', updated_at = ? WHERE id = ?", now(), r.id);
      clearReminders(req.user, r.id, 'Referral cancelled');
      db.audit(req.user.id, 'referral_cancelled', r.id);
    });
    return showReferral(getReferral(req.user, req.params));
  });

  // Emergencies whose arrival is not confirmed yet. The app shows these as a red alert. Without a confirmed arrival after
  // the time limit, the doctor (supervisor) of the district is alerted too.
  app.get('/alerts', care, async (req) => {
    const [where, v] = scope(req.user);
    return db.all(`SELECT r.*, p.code, p.phone_enc, p.name_enc, w.name AS worker, w.phone AS worker_phone FROM referrals r JOIN patients p ON p.id = r.patient_id JOIN users w ON w.id = p.created_by
      WHERE ${where} AND r.urgency = 'emergency' AND r.status IN ('open','booked') ORDER BY r.urgent_at LIMIT 200`, v).map((r) => {
      const minutes = Math.floor((Date.now() - Date.parse(r.urgent_at)) / 60_000);
      return { ...showReferral(r), patientName: vault.openText(r.name_enc), patientPhone: vault.openText(r.phone_enc), worker: r.worker, workerPhone: r.worker_phone, minutesWaiting: minutes, overdue: minutes >= ARRIVAL_LIMIT_MINUTES };
    });
  });
  // on_the_way: the patient has left. handled: a supervisor has taken over. hospital_told: the old booking was cancelled by phone.
  app.post('/referrals/:id/progress', care, async (req) => {
    const { step } = z.strictObject({ step: z.enum(['on_the_way', 'handled', 'hospital_told']) }).parse(req.body);
    const r = getActive(req.user, req.params);
    if (step === 'handled' && req.user.role !== 'doctor') throw new HttpError(403, 'Only a doctor can take over an alert.');
    if (step === 'hospital_told' && !r.old_appointment_at) throw new HttpError(409, 'There is no old booking to cancel.');
    db.tx(() => takeStep(req.user, r, step, now()));
    return showReferral(getReferral(req.user, req.params));
  });

  // Reminders are a call list for staff. No SMS or WhatsApp service is connected yet.
  app.get('/reminders', care, async (req) => {
    const [where, v] = scope(req.user);
    return db.all(`SELECT m.id, m.kind, m.due_at, r.id AS referral_id, r.urgency, p.id AS patient_id, p.code, p.phone_enc
      FROM reminders m JOIN referrals r ON r.id = m.referral_id JOIN patients p ON p.id = r.patient_id
      WHERE ${where} AND m.done_at IS NULL AND m.due_at <= ? AND r.status IN ('open','booked') ORDER BY m.due_at LIMIT 200`, v, now())
      .map((m) => ({ id: m.id, kind: m.kind, dueAt: m.due_at, referralId: m.referral_id, urgency: m.urgency, patientId: m.patient_id, patientCode: m.code, phone: vault.openText(m.phone_enc) }));
  });
  app.post('/reminders/:id/done', care, async (req) => {
    const b = z.strictObject({ note: z.string().max(500).optional(), remindAgainInHours: z.number().min(1).max(720).optional() }).parse(req.body ?? {});
    const m = db.get('SELECT * FROM reminders WHERE id = ? AND done_at IS NULL', Id.parse(req.params).id);
    if (!m) throw new HttpError(404, 'Reminder not found.');
    getReferral(req.user, { id: m.referral_id });
    db.tx(() => {
      db.run('UPDATE reminders SET done_at = ?, done_by = ?, note = ? WHERE id = ?', now(), req.user.id, b.note ?? null, m.id);
      if (b.remindAgainInHours) remind(db, m.referral_id, m.kind, Date.now() + b.remindAgainInHours * HOUR);
    });
    return { ok: true };
  });

  // ---- Programme results. Totals only, no patient details.
  app.get('/metrics', { preHandler: allow(db, 'admin', 'doctor') }, async (req) => {
    const district = req.user.district;
    const query = (sql: string) => db.all(sql, district);
    const referrals = "FROM referrals r JOIN patients p ON p.id = r.patient_id WHERE p.district = ? AND r.status != 'cancelled'";
    const photos = 'FROM eye_photos e JOIN patients p ON p.id = e.patient_id WHERE p.district = ?';
    const count = (rows: Row[], keep: (r: Row) => boolean = () => true) => rows.filter(keep).reduce((a, r) => a + (r.n as number), 0);
    const arrival = (rows: Row[]) => {
      const referred = count(rows), seen = count(rows, (r) => r.status === 'seen');
      return { referred, seen, arrivalRate: referred ? seen / referred : null };
    };
    const byStatus = query(`SELECT p.sex, r.status, COUNT(*) n ${referrals} GROUP BY 1, 2`);
    const byOutcome = query(`SELECT e.outcome, COUNT(*) n ${photos} GROUP BY 1`);
    const total = count(byOutcome), unreadable = count(byOutcome, (r) => r.outcome === 'retake' || r.outcome === 'refer_unreadable');
    return {
      district,
      patients: query('SELECT COUNT(*) n FROM patients p WHERE p.district = ?')[0]!.n,
      referrals: {
        ...arrival(byStatus),
        female: arrival(byStatus.filter((r) => r.sex === 'female')),
        male: arrival(byStatus.filter((r) => r.sex === 'male')),
        averageDaysToSeen: query(`SELECT AVG(julianday(r.seen_at) - julianday(r.created_at)) d ${referrals} AND r.status = 'seen'`)[0]!.d,
        whyNotSeen: Object.fromEntries(query(`SELECT r.barrier, COUNT(*) n ${referrals} AND r.status = 'closed_not_seen' GROUP BY 1`).map((r) => [r.barrier, r.n])),
      },
      eyePhotos: { total, unreadableRate: total ? unreadable / total : null, byOutcome: Object.fromEntries(byOutcome.map((r) => [r.outcome, r.n])) },
      aiVersusDoctor: query(`SELECT e.outcome AS ai, e.doctor_decision AS doctor, COUNT(*) n ${photos}
        AND e.reviewed_at IS NOT NULL AND e.outcome IN ('refer','no_refer') GROUP BY 1, 2`),
    };
  });

  // ---- The app screens. Only files that exist when the server starts can be requested.
  if (webDir) {
    const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
    const urls: string[] = [], read: (() => Promise<string | Buffer>)[] = [];
    const serve = (url: string, type: string, get: () => Promise<string | Buffer>) => {
      if (url !== '/sw.js') { urls.push(url); read.push(get); }
      app.get(url, { config: { rateLimit: false } }, async (_req, reply) =>
        reply.type(type).header('Cache-Control', 'no-cache').header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer')
          .header('Content-Security-Policy', "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'").send(await get()));
    };
    for (const f of readdirSync(webDir, { recursive: true, withFileTypes: true })) {
      const type = TYPES[extname(f.name)];
      if (!f.isFile() || !type) continue;
      const path = join(f.parentPath, f.name), url = path.slice(webDir.length).replaceAll('\\', '/');
      if (url !== '/sw.js') serve(url === '/index.html' ? '/' : url, type, () => readFile(path));
    }
    // The phone decides offline with exactly the same rules as the server: these two files are the source, without the types.
    for (const name of ['triage', 'symptoms'])
      serve(`/${name}.js`, TYPES['.js']!, async () => stripTypeScriptTypes(await readFile(join(import.meta.dirname, `${name}.ts`), 'utf8')));
    // The offline copy on the phone is replaced as soon as any file changes.
    serve('/sw.js', TYPES['.js']!, async () => {
      const hash = createHash('sha256');
      for (const get of read) hash.update(await get());
      return (await readFile(join(webDir, 'sw.js'), 'utf8')).replace('__VERSION__', hash.digest('hex').slice(0, 16)).replace("'__FILES__'", JSON.stringify(urls));
    });
  }

  return app;
}
