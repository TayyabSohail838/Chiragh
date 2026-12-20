import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { User } from './auth.ts';
import { type Row, type Store, type Vault, newId, now } from './db.ts';
import { CHECKS, SYMPTOMS, URGENCY_RANK, type Urgency, triage } from './triage.ts';

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) { super(message); this.statusCode = statusCode; }
}

const thisYear = () => new Date().getFullYear();

/** When it really happened, for records saved offline. A wrong phone clock can't put it in the future or more than 30 days back. */
export const happenedAt = (t: string | undefined) => new Date(Math.min(Date.now(), Math.max(Date.now() - 30 * 864e5, t ? Date.parse(t) : Date.now()))).toISOString();
const RecordedAt = z.iso.datetime({ offset: true }).optional();

export const PatientBody = z.strictObject({
  id: z.uuid().optional(), // Made on the phone, so a record saved offline is never stored twice.
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().regex(/^\+?\d{10,14}$/, 'Use digits only, for example 03001234567').optional(),
  birthYear: z.int().min(1900).refine((y) => y <= thisYear(), 'Birth year is in the future'),
  sex: z.enum(['female', 'male']),
  knownDiabetes: z.boolean(),
  consentCare: z.literal(true, { error: 'Consent is needed before saving a patient.' }),
  consentResearch: z.boolean().default(false),
  recordedAt: RecordedAt,
});

export const TriageBody = z.strictObject({
  id: z.uuid().optional(),
  waistCm: z.number().min(40).max(200).optional(),
  familyHistory: z.boolean().optional(),
  pregnant: z.boolean().optional(),
  glucoseMgDl: z.number().min(10).max(1000).optional(),
  symptoms: z.array(z.enum(SYMPTOMS)).max(SYMPTOMS.length),
  checks: z.partialRecord(z.enum(CHECKS), z.boolean()).optional(),
  recordedAt: RecordedAt,
  symptomsConfirmed: z.literal(true, { error: 'The health worker must confirm the symptoms first.' }),
});

/** Health workers see their own patients. Technicians and doctors see their district. Admins see totals only. */
export function scope(u: User): [string, string] {
  if (u.role === 'lhw') return ['p.created_by = ?', u.id];
  if (u.role === 'admin') return ['? IS NULL', u.id];
  return ['p.district = ?', u.district];
}

export function getPatient(db: Store, u: User, id: string): Row {
  const [where, v] = scope(u);
  const p = db.get(`SELECT p.* FROM patients p WHERE p.id = ? AND ${where}`, id, v);
  if (!p) throw new HttpError(404, 'Patient not found.');
  return p;
}

export const showPatient = (p: Row, vault: Vault) => ({
  id: p.id, code: p.code, name: vault.openText(p.name_enc), phone: vault.openText(p.phone_enc), birthYear: p.birth_year,
  sex: p.sex, district: p.district, knownDiabetes: !!p.known_diabetes, consentResearch: !!p.consent_research_at, createdAt: p.created_at,
});

const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // No I, L, O, 0 or 1, which are easy to misread.
function newCode(db: Store): string {
  for (;;) {
    const code = 'P-' + Array.from({ length: 6 }, () => CODE[randomInt(CODE.length)]).join('');
    if (!db.get('SELECT 1 FROM patients WHERE code = ?', code)) return code;
  }
}

export function createPatient(db: Store, vault: Vault, u: User, b: z.infer<typeof PatientBody>): Row {
  const old = b.id && db.get('SELECT * FROM patients WHERE id = ?', b.id);
  if (old) {
    if (old.created_by !== u.id) throw new HttpError(409, 'This patient ID is already in use.');
    return old;
  }
  const id = b.id ?? newId(), t = happenedAt(b.recordedAt);
  db.insert('patients', {
    id, code: newCode(db), name_enc: vault.sealText(b.name), phone_enc: vault.sealText(b.phone), birth_year: b.birthYear, sex: b.sex,
    district: u.district, known_diabetes: b.knownDiabetes ? 1 : 0, consent_care_at: t, consent_research_at: b.consentResearch ? t : null,
    created_by: u.id, created_at: t,
  });
  db.audit(u.id, 'patient_created', id);
  return db.get('SELECT * FROM patients WHERE id = ?', id)!;
}

const HOUR = 36e5;
const FIRST_FOLLOW_UP: Record<Urgency, number> = { emergency: HOUR, urgent: 24 * HOUR, soon: 72 * HOUR, routine: 168 * HOUR };

export function remind(db: Store, referralId: string, kind: 'call_patient' | 'book_visit' | 'check_arrival', at: number) {
  db.insert('reminders', { id: newId(), referral_id: referralId, due_at: new Date(at).toISOString(), kind });
}

/**
 * One active referral per patient. A second reason is added to it, and urgency can only go up.
 * If urgency goes up, an existing appointment no longer fits, so the referral must be booked again.
 */
export function openReferral(db: Store, u: User, patientId: string, source: 'triage' | 'eye_photo' | 'doctor', sourceId: string, urgency: Urgency, reason: string, at = now()): string {
  const firstStep = urgency === 'emergency' ? 'check_arrival' : 'book_visit';
  const old = db.get("SELECT * FROM referrals WHERE patient_id = ? AND status IN ('open','booked')", patientId);
  if (old) {
    const higher = URGENCY_RANK[urgency] < URGENCY_RANK[old.urgency as Urgency];
    const reasons = old.reason.includes(reason) ? old.reason : higher ? `${reason}; ${old.reason}` : `${old.reason}; ${reason}`;
    db.run('UPDATE referrals SET urgency = ?, reason = ?, photo_only = ?, updated_at = ? WHERE id = ?', higher ? urgency : old.urgency, reasons, old.photo_only && source === 'eye_photo' ? 1 : 0, now(), old.id);
    if (higher) {
      db.run(`UPDATE referrals SET status = 'open', urgent_at = ?, on_the_way_at = NULL, handled_by = NULL, handled_at = NULL, hospital_told_at = NULL,
        old_appointment_at = appointment_at, old_place = place, appointment_at = NULL, place = NULL WHERE id = ?`, at, old.id);
      db.run("UPDATE reminders SET done_at = ?, done_by = ?, note = 'Replaced: now more urgent' WHERE referral_id = ? AND done_at IS NULL", now(), u.id, old.id);
      remind(db, old.id, firstStep, Date.parse(at) + FIRST_FOLLOW_UP[urgency]);
      db.audit(u.id, 'referral_more_urgent', old.id);
    }
    return old.id;
  }
  const id = newId(), t = at;
  db.insert('referrals', { id, patient_id: patientId, source, source_id: sourceId, photo_only: source === 'eye_photo' ? 1 : 0, urgency, reason, urgent_at: t, created_by: u.id, created_at: t, updated_at: t });
  remind(db, id, firstStep, Date.parse(at) + FIRST_FOLLOW_UP[urgency]);
  db.audit(u.id, 'referral_opened', id);
  return id;
}

export function createTriage(db: Store, u: User, patientId: string, b: z.infer<typeof TriageBody>) {
  const p = getPatient(db, u, patientId);
  const old = b.id && db.get('SELECT * FROM triages WHERE id = ?', b.id);
  if (old) {
    if (old.created_by !== u.id || old.patient_id !== p.id) throw new HttpError(409, 'This triage ID is already in use.');
    return { id: old.id as string, ...JSON.parse(old.result), referralId: old.referral_id };
  }
  const { id: given, symptomsConfirmed: _, recordedAt, ...answers } = b, at = happenedAt(recordedAt);
  const input = { ...answers, age: thisYear() - p.birth_year, sex: p.sex, knownDiabetes: !!p.known_diabetes };
  const result = triage(input), id = given ?? newId();
  const needsDoctor = result.actions.includes('go_to_hospital_now') || result.actions.includes('see_doctor');
  const referralId = needsDoctor ? openReferral(db, u, p.id, 'triage', id, result.urgency, result.reasons.join('; '), at) : null;
  db.insert('triages', {
    id, patient_id: p.id, input: JSON.stringify(input), result: JSON.stringify(result), urgency: result.urgency,
    rules_version: result.rulesVersion, referral_id: referralId, created_by: u.id, created_at: at,
  });
  return { id, ...result, referralId };
}
