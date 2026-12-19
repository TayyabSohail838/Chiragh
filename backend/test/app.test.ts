// The app screens must know every symptom, question and reason of the backend.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECKS, FOLLOW_UP, SYMPTOMS } from '../src/triage.ts';
// @ts-ignore: plain JavaScript files of the app
import { FOLLOW_UP as APP_FOLLOW_UP, FROM_SERVER, T } from '../../app/i18n.js';
// @ts-ignore
import { ICONS } from '../../app/icons.js';

test('every symptom has a picture and words, and follow-up questions match', () => {
  assert.deepEqual(Object.keys(ICONS).sort(), [...SYMPTOMS].sort());
  assert.deepEqual(APP_FOLLOW_UP, FOLLOW_UP);
  for (const k of [...SYMPTOMS, ...CHECKS.map((c) => 'q_' + c)]) assert.equal(T[k]?.length, 2, k);
});

test('every reason and every word on screen has an Urdu version', () => {
  const rules = readFileSync(new URL('../src/triage.ts', import.meta.url), 'utf8').replace(/export const SYMPTOMS[^]*?as const;/, '');
  const reasons = [...rules.matchAll(/'([A-Z][a-z][^'\n]*)'/g)].map((m) => m[1]!).filter((r) => !r.startsWith('This is not'));
  assert.ok(reasons.length > 20);
  for (const r of reasons) assert.ok(FROM_SERVER[r], r);
  const app = readFileSync(new URL('../../app/app.js', import.meta.url), 'utf8');
  for (const [, k] of app.matchAll(/\bt\('(\w+)'\)/g)) assert.ok(T[k!], k);
});
