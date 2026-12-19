import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSymptoms } from '../src/symptoms.ts';
import { type TriageInput, rapidScore, triage } from '../src/triage.ts';

const base: TriageInput = { age: 30, sex: 'female', waistCm: 70, familyHistory: false, knownDiabetes: false, symptoms: [] };

test('RAPID score follows the published points', () => {
  const s = (age: number, sex: 'female' | 'male', waistCm: number, familyHistory: boolean) => rapidScore({ age, sex, waistCm, familyHistory }).score;
  assert.equal(s(39, 'female', 79, false), 0);
  assert.equal(s(40, 'female', 79, false), 1);
  assert.equal(s(50, 'female', 79, false), 1);
  assert.equal(s(51, 'female', 79, false), 3);
  assert.equal(s(30, 'female', 80, false), 2);
  assert.equal(s(30, 'male', 89, false), 0);
  assert.equal(s(30, 'male', 90, false), 2);
  assert.equal(s(51, 'male', 90, true), 6);
  assert.equal(rapidScore({ age: 45, sex: 'male', waistCm: 95, familyHistory: true }).atRisk, true);
});

test('missing answers never look like low risk', () => {
  const r = triage({ ...base, waistCm: undefined, familyHistory: undefined });
  assert.equal(r.rapid.score, null);
  assert.equal(r.rapid.atRisk, null);
  assert.ok(r.actions.includes('glucose_test'));
});

test('every emergency sign sends the person to hospital, with no competing advice', () => {
  for (const s of ['unconscious_or_confused', 'seizure', 'chest_pain', 'one_sided_weakness', 'sudden_vision_loss'] as const) {
    const r = triage({ ...base, symptoms: [s] });
    assert.equal(r.urgency, 'emergency', s);
    assert.deepEqual(r.actions, ['go_to_hospital_now'], s);
  }
  assert.equal(triage({ ...base, knownDiabetes: true, symptoms: ['fast_or_deep_breathing'] }).urgency, 'emergency');
});

test('blood sugar limits', () => {
  const u = (glucoseMgDl: number, extra = {}) => triage({ ...base, glucoseMgDl, ...extra }).urgency;
  assert.equal(u(53), 'emergency');
  assert.equal(u(69), 'urgent');
  assert.equal(u(100), 'routine');
  assert.equal(u(140), 'soon');
  assert.equal(u(140, { pregnant: true }), 'urgent');
  assert.equal(u(299), 'soon');
  assert.equal(u(300), 'urgent');
  assert.equal(u(300, { symptoms: ['repeated_vomiting'] }), 'emergency');
});

test('symptoms lead to a glucose test even when the risk score is low', () => {
  const r = triage({ ...base, symptoms: ['very_thirsty'] });
  assert.equal(r.rapid.atRisk, false);
  assert.equal(r.urgency, 'soon');
  assert.ok(r.actions.includes('glucose_test'));
});

test('people with diabetes are offered an eye check', () => {
  assert.ok(triage({ ...base, knownDiabetes: true }).actions.includes('eye_check'));
  assert.ok(triage({ ...base, glucoseMgDl: 220 }).actions.includes('eye_check'));
});

test('adding a symptom never lowers urgency', () => {
  const rank = { emergency: 0, urgent: 1, soon: 2, routine: 3 };
  const all = ['unconscious_or_confused', 'fast_or_deep_breathing', 'repeated_vomiting', 'foot_wound', 'fever', 'blurred_vision', 'very_thirsty', 'tiredness', 'numb_feet'] as const;
  for (const a of all) for (const b of all) for (const g of [undefined, 60, 100, 210, 320])
    assert.ok(rank[triage({ ...base, glucoseMgDl: g, symptoms: [a, b] }).urgency] <= rank[triage({ ...base, glucoseMgDl: g, symptoms: [a] }).urgency], `${a}+${b} ${g}`);
});

test('Urdu and Roman Urdu symptoms', () => {
  const found = (t: string) => findSymptoms(t).filter((s) => !s.maybeNegated).map((s) => s.symptom).sort();
  assert.deepEqual(found('مجھے بہت پیاس لگتی ہے اور بار بار پیشاب آتا ہے'), ['frequent_urination', 'very_thirsty']);
  assert.deepEqual(found('سینے میں درد ہے، سانس پھول رہا ہے'), ['chest_pain', 'fast_or_deep_breathing']);
  assert.deepEqual(found('پاؤں میں زخم ہے'), ['foot_wound']);
  assert.deepEqual(found('دھندلا نظر آتا ہے'), ['blurred_vision']);
  assert.deepEqual(found('mujhe bukhar hai aur pyas lagti hai'), ['fever', 'very_thirsty']);
  assert.deepEqual(found('ہمارے علاقے میں پانی کم ہے'), []);
});

test('"no fever" is marked as possibly negated, "not conscious" is not', () => {
  assert.deepEqual(findSymptoms('بخار نہیں ہے').map((s) => [s.symptom, s.maybeNegated]), [['fever', true]]);
  assert.deepEqual(findSymptoms('اس کو ہوش نہیں').map((s) => [s.symptom, s.maybeNegated]), [['unconscious_or_confused', false]]);
});

test('symptoms are found in everyday sentences with words in between', () => {
  const cases = [['میری والدہ کے سینے میں کل رات سے درد ہے', 'chest_pain'], ['seene mein bohat dard hai', 'chest_pain'], ['ان کی نظر اچانک چلی گئی', 'sudden_vision_loss'],
    ['رات کو پیشاب بار بار آتا ہے', 'frequent_urination'], ['بے\u200cہوش ہو گیا', 'unconscious_or_confused'], ['جسم کا ایک حصہ سن ہے', 'one_sided_weakness'],
    ['پیر کا زخم ٹھیک نہیں ہو رہا', 'foot_wound'], ['مجھے بخار نہیں ہے لیکن سینے میں درد ہے', 'chest_pain']] as const;
  for (const [text, symptom] of cases) assert.ok(findSymptoms(text).some((s) => s.symptom === symptom && !s.maybeNegated), `${symptom}: ${text}`);
});

test('ordinary sentences do not give symptoms', () => {
  for (const text of ['she has multiple children', 'باجی نے فون سنا', 'نظر ٹھیک ہے', 'میں ٹھیک ہوں کوئی تکلیف نہیں', 'آج بارش زیادہ ہوئی']) assert.deepEqual(findSymptoms(text), [], text);
});

test('a foot wound, repeated vomiting or fever never ends with only healthy advice', () => {
  for (const s of ['foot_wound', 'repeated_vomiting', 'fever'] as const) {
    const r = triage({ ...base, symptoms: [s] });
    assert.ok(r.actions.includes('see_doctor') && !r.actions.includes('healthy_advice'), s);
    if (s !== 'fever') assert.ok(r.urgency !== 'routine' && r.actions.includes('glucose_test'), s);
  }
});

test('follow-up questions: any danger sign means hospital now, and "not sure" never counts as "no"', () => {
  const no = { wound_black: false, wound_smell: false, wound_swollen: false, fever: false };
  assert.equal(triage({ ...base, symptoms: ['foot_wound'], checks: no }).urgency, 'soon');
  for (const c of ['wound_black', 'wound_smell', 'wound_swollen', 'fever'] as const)
    assert.deepEqual(triage({ ...base, symptoms: ['foot_wound'], checks: { ...no, [c]: true } }).actions, ['go_to_hospital_now'], c);
  assert.equal(triage({ ...base, symptoms: ['repeated_vomiting'], checks: { cannot_keep_water: true } }).urgency, 'emergency');
  const unsure = triage({ ...base, symptoms: ['foot_wound'], checks: { ...no, wound_black: undefined } });
  assert.deepEqual([unsure.urgency, unsure.unanswered], ['urgent', ['wound_black']]);
});
