import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('lhw','technician','doctor','admin')), district TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
-- name_enc and phone_enc are encrypted. Everything else is kept minimal.
CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name_enc TEXT, phone_enc TEXT,
  birth_year INTEGER NOT NULL, sex TEXT NOT NULL CHECK (sex IN ('female','male')), district TEXT NOT NULL,
  known_diabetes INTEGER NOT NULL, consent_care_at TEXT NOT NULL, consent_research_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS triages (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id), input TEXT NOT NULL, result TEXT NOT NULL,
  urgency TEXT NOT NULL, rules_version TEXT NOT NULL, referral_id TEXT, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS eye_photos (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id), eye TEXT NOT NULL CHECK (eye IN ('left','right')),
  camera TEXT NOT NULL, dilated INTEGER NOT NULL, file TEXT NOT NULL, file_hash TEXT NOT NULL, heatmap_file TEXT,
  outcome TEXT NOT NULL CHECK (outcome IN ('refer','no_refer','retake','refer_unreadable','pending_review')),
  reason TEXT NOT NULL, needs_review INTEGER NOT NULL, refer_score REAL, quality_score REAL, model_version TEXT,
  doctor_decision TEXT CHECK (doctor_decision IN ('refer','no_refer','retake')), doctor_note TEXT, reviewed_by TEXT REFERENCES users(id), reviewed_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id), source TEXT NOT NULL CHECK (source IN ('triage','eye_photo','doctor')), source_id TEXT,
  photo_only INTEGER NOT NULL, -- 1 while every reason comes from an AI photo result, so a doctor's review may cancel it
  urgency TEXT NOT NULL CHECK (urgency IN ('emergency','urgent','soon','routine')), reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','booked','seen','closed_not_seen','cancelled')) DEFAULT 'open',
  urgent_at TEXT NOT NULL, -- when the current urgency started
  on_the_way_at TEXT, handled_by TEXT REFERENCES users(id), handled_at TEXT, -- emergencies: patient has left, supervisor has taken over
  old_appointment_at TEXT, old_place TEXT, hospital_told_at TEXT, -- booking that a new emergency replaced
  appointment_at TEXT, place TEXT, barrier TEXT, outcome_note TEXT, seen_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS referrals_status ON referrals(status);
CREATE INDEX IF NOT EXISTS photos_patient ON eye_photos(patient_id);
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY, referral_id TEXT NOT NULL REFERENCES referrals(id), due_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('call_patient','book_visit','check_arrival')), done_at TEXT, done_by TEXT REFERENCES users(id), note TEXT);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, target TEXT);
`;

export const now = () => new Date().toISOString();
export const newId = () => randomUUID();

/** AES-256-GCM. Output: 12-byte IV, 16-byte tag, then ciphertext. */
export class Vault {
  #key: Buffer;
  constructor(base64Key: string) {
    this.#key = Buffer.from(base64Key, 'base64');
    if (this.#key.length !== 32) throw new Error('DATA_KEY must be 32 bytes in base64. Run: npm run setup');
  }
  seal(data: Buffer): Buffer {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.#key, iv);
    const body = Buffer.concat([c.update(data), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]);
  }
  open(sealed: Buffer): Buffer {
    const d = createDecipheriv('aes-256-gcm', this.#key, sealed.subarray(0, 12));
    d.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([d.update(sealed.subarray(28)), d.final()]);
  }
  sealText = (t: string | undefined | null) => (t ? this.seal(Buffer.from(t, 'utf8')).toString('base64') : null);
  openText = (t: string | null) => (t ? this.open(Buffer.from(t, 'base64')).toString('utf8') : null);
}

type Value = string | number | null;
export type Row = Record<string, any>;

export class Store {
  #db: DatabaseSync;
  constructor(dataDir: string | null) {
    if (dataDir) mkdirSync(dataDir, { recursive: true });
    this.#db = new DatabaseSync(dataDir ? join(dataDir, 'app.db') : ':memory:');
    this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.#db.exec(SCHEMA);
  }
  get(sql: string, ...v: Value[]): Row | undefined { return this.#db.prepare(sql).get(...v) as Row | undefined; }
  all(sql: string, ...v: Value[]): Row[] { return this.#db.prepare(sql).all(...v) as Row[]; }
  run(sql: string, ...v: Value[]) { return this.#db.prepare(sql).run(...v); }
  /** Table and column names always come from our own code, never from a request. */
  insert(table: string, row: Record<string, Value>) {
    const k = Object.keys(row);
    this.#db.prepare(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(row));
  }
  tx<T>(fn: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); this.#db.exec('COMMIT'); return r; } catch (e) { this.#db.exec('ROLLBACK'); throw e; }
  }
  audit(userId: string | null, action: string, target?: string) {
    this.run('INSERT INTO audit (at, user_id, action, target) VALUES (?,?,?,?)', now(), userId, action, target ?? null);
  }
  close() { this.#db.close(); }
}
