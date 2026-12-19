// Fills an empty database with demo accounts and made-up patients. Refuses to touch a database that has users.
import { randomBytes } from 'node:crypto';
import { type User, hashPassword } from '../src/auth.ts';
import { createPatient, createTriage } from '../src/care.ts';
import { Store, Vault, newId, now } from '../src/db.ts';

const db = new Store(process.env.DATA_DIR ?? './data');
const vault = new Vault(process.env.DATA_KEY ?? '');
if (db.get('SELECT 1 FROM users')) {
  console.log('The database already has users. Nothing changed. To start again, delete the data folder.');
  process.exit(0);
}

const district = 'Demo District';
const password = randomBytes(9).toString('base64url');
const users: Record<string, User> = {};
for (const [role, name, phone] of [['admin', 'Demo Admin', '03000000001'], ['lhw', 'Demo Health Worker', '03000000002'], ['technician', 'Demo Technician', '03000000003'], ['doctor', 'Demo Doctor', '03000000004']] as const) {
  users[role] = { id: newId(), name, role, district };
  db.insert('users', { ...users[role], phone, password: await hashPassword(password), created_at: now() });
}

const year = new Date().getFullYear();
for (const [patient, answers] of [
  [{ name: 'Demo Patient A', birthYear: year - 58, sex: 'female', knownDiabetes: true }, { waistCm: 96, familyHistory: true, symptoms: ['foot_wound', 'fever'], glucoseMgDl: 265 }],
  [{ name: 'Demo Patient B', birthYear: year - 47, sex: 'male', knownDiabetes: false }, { waistCm: 102, familyHistory: true, symptoms: ['very_thirsty', 'frequent_urination'] }],
  [{ name: 'Demo Patient C', birthYear: year - 29, sex: 'female', knownDiabetes: false }, { waistCm: 72, familyHistory: false, symptoms: [] }],
  [{ name: 'Demo Patient D', birthYear: year - 64, sex: 'male', knownDiabetes: true }, { waistCm: 99, familyHistory: false, symptoms: ['sudden_vision_loss'] }],
] as const) {
  const p = createPatient(db, vault, users.lhw!, { ...patient, consentCare: true, consentResearch: false });
  createTriage(db, users.lhw!, p.id, { ...answers, symptoms: [...answers.symptoms], symptomsConfirmed: true });
}
console.log(`Demo data added. All patients are made up.\nSign in with 03000000001 (admin), ...02 (health worker), ...03 (technician) or ...04 (doctor).\nPassword for all four: ${password}`);
db.close();
