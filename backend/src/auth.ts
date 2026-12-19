import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type Store, now } from './db.ts';

export type Role = 'lhw' | 'technician' | 'doctor' | 'admin';
export interface User { id: string; name: string; role: Role; district: string }
declare module 'fastify' { interface FastifyRequest { user: User } }

const derive = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const SESSION_DAYS = 7;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await derive(password, salt, 32)).toString('base64')}`;
}
export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split('.').map((v) => Buffer.from(v, 'base64'));
  return timingSafeEqual(await derive(password, salt!, 32), hash!);
}
// Checked when the phone number is unknown, so response time does not reveal which numbers exist.
const DUMMY = await hashPassword(randomBytes(12).toString('hex'));
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

// Slows down guessing on one account from many addresses. Unknown numbers are treated the same, so this reveals nothing.
const MAX_FAILURES = 10, LOCK_MS = 15 * 60_000;
const failures = new Map<string, { count: number; until: number }>();
function tooManyFailures(phone: string): boolean {
  const f = failures.get(phone);
  if (f && f.until < Date.now()) failures.delete(phone);
  return (failures.get(phone)?.count ?? 0) >= MAX_FAILURES;
}
function recordFailure(phone: string) {
  if (failures.size > 10_000) for (const [k, f] of failures) if (f.until < Date.now()) failures.delete(k);
  failures.set(phone, { count: (failures.get(phone)?.count ?? 0) + 1, until: Date.now() + LOCK_MS });
}

export async function login(db: Store, phone: string, password: string) {
  if (tooManyFailures(phone)) return 'locked' as const;
  const u = db.get('SELECT * FROM users WHERE phone = ? AND active = 1', phone);
  const ok = await checkPassword(password, u?.password ?? DUMMY);
  if (!u || !ok) { recordFailure(phone); db.audit(u?.id ?? null, 'login_failed'); return null; }
  failures.delete(phone);
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.run('DELETE FROM sessions WHERE expires_at < ?', now());
  db.insert('sessions', { token_hash: digest(token), user_id: u.id, expires_at: expires });
  db.audit(u.id, 'login');
  return { token, expiresAt: expires, user: { id: u.id, name: u.name, role: u.role, district: u.district } as User };
}

const bearer = (req: FastifyRequest) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];

export function logout(db: Store, req: FastifyRequest) {
  const t = bearer(req);
  if (t) db.run('DELETE FROM sessions WHERE token_hash = ?', digest(t));
}

/** Route guard: signed in and, if roles are given, holding one of them. */
export const allow = (db: Store, ...roles: Role[]) => async (req: FastifyRequest, reply: FastifyReply) => {
  const t = bearer(req);
  const u = t && db.get(`SELECT u.id, u.name, u.role, u.district FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`, digest(t), now());
  if (!u) return reply.code(401).send({ error: 'Please sign in.' });
  if (roles.length && !roles.includes(u.role)) return reply.code(403).send({ error: 'Your role cannot do this.' });
  req.user = { ...u } as User;
};
