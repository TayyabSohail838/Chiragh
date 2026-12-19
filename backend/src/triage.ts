// Triage rules. DRAFT: not clinically approved. A doctor must review every rule and number here.
// Urgency is decided only by these fixed rules, never by an AI model.

export const RULES_VERSION = 'draft-0.2';
export const CLINICALLY_APPROVED = false;

export const SYMPTOMS = [
  'unconscious_or_confused', 'seizure', 'fast_or_deep_breathing', 'repeated_vomiting', 'chest_pain',
  'one_sided_weakness', 'sudden_vision_loss', 'foot_wound', 'fever', 'blurred_vision',
  'very_thirsty', 'frequent_urination', 'weight_loss', 'tiredness', 'numb_feet',
] as const;
export type Symptom = (typeof SYMPTOMS)[number];

/** Danger-sign questions asked after a symptom. Any "yes" means hospital the same day. */
export const CHECKS = ['wound_black', 'wound_smell', 'wound_swollen', 'fever', 'cannot_keep_water'] as const;
export type Check = (typeof CHECKS)[number];
export const FOLLOW_UP: Partial<Record<Symptom, readonly Check[]>> = {
  foot_wound: ['wound_black', 'wound_smell', 'wound_swollen', 'fever'],
  repeated_vomiting: ['cannot_keep_water'],
};

export type Urgency = 'emergency' | 'urgent' | 'soon' | 'routine';
export const URGENCY_RANK: Record<Urgency, number> = { emergency: 0, urgent: 1, soon: 2, routine: 3 };

export type Action = 'go_to_hospital_now' | 'see_doctor' | 'glucose_test' | 'eye_check' | 'healthy_advice';

export interface TriageInput {
  age: number;
  sex: 'female' | 'male';
  waistCm?: number | undefined;
  familyHistory?: boolean | undefined;
  knownDiabetes: boolean;
  pregnant?: boolean | undefined;
  glucoseMgDl?: number | undefined;
  symptoms: Symptom[];
  /** Leave an answer out when the worker is not sure. It is then treated as not checked, never as "no". */
  checks?: Partial<Record<Check, boolean | undefined>> | undefined;
}

export interface TriageResult {
  urgency: Urgency;
  reasons: string[];
  actions: Action[];
  /** Danger signs nobody checked. */
  unanswered: Check[];
  rapid: { score: number | null; atRisk: boolean | null; missing: string[] };
  rulesVersion: string;
  clinicallyApproved: boolean;
  notice: string;
}

/**
 * RAPID score as described in NDSP 09 (Basit et al., 2021): age 40-50 = 1, over 50 = 3,
 * waist >= 80 cm (women) / 90 cm (men) = 2, family history = 1. At risk from 4.
 * The paper does not state a value for under 40; we use 0.
 */
export function rapidScore(i: Pick<TriageInput, 'age' | 'sex' | 'waistCm' | 'familyHistory'>): TriageResult['rapid'] {
  const missing: string[] = [];
  if (i.waistCm === undefined) missing.push('waistCm');
  if (i.familyHistory === undefined) missing.push('familyHistory');
  const known =
    (i.age > 50 ? 3 : i.age >= 40 ? 1 : 0) +
    (i.waistCm !== undefined && i.waistCm >= (i.sex === 'female' ? 80 : 90) ? 2 : 0) +
    (i.familyHistory ? 1 : 0);
  // With answers missing, a high partial score is still valid, but a low one must not look like "safe".
  if (missing.length && known < 4) return { score: null, atRisk: null, missing };
  return { score: known, atRisk: known >= 4, missing };
}

const EMERGENCY: Partial<Record<Symptom, string>> = {
  unconscious_or_confused: 'Unconscious or confused',
  seizure: 'Seizure (fit)',
  chest_pain: 'Chest pain',
  one_sided_weakness: 'Weakness on one side (possible stroke)',
  sudden_vision_loss: 'Sudden loss of vision',
};
const CLASSIC: Symptom[] = ['very_thirsty', 'frequent_urination', 'weight_loss'];

export function triage(i: TriageInput): TriageResult {
  const has = (s: Symptom) => i.symptoms.includes(s);
  const found: { u: Urgency; reason: string }[] = [];
  const actions = new Set<Action>();
  let urgency = 'routine' as Urgency;
  const raise = (u: Urgency, reason: string) => {
    if (URGENCY_RANK[u] < URGENCY_RANK[urgency]) urgency = u;
    found.push({ u, reason });
  };
  const g = i.glucoseMgDl;
  const answer = (c: Check) => (c === 'fever' && has('fever') ? true : i.checks?.[c]);
  const asked = [...new Set(i.symptoms.flatMap((s) => FOLLOW_UP[s] ?? []))];
  const unanswered = asked.filter((c) => answer(c) === undefined);
  const rapid = rapidScore(i);

  for (const s of i.symptoms) if (EMERGENCY[s]) raise('emergency', EMERGENCY[s]);
  if (has('fast_or_deep_breathing') && (has('repeated_vomiting') || i.knownDiabetes || (g ?? 0) >= 250))
    raise('emergency', 'Fast or deep breathing with signs of a diabetes emergency');
  else if (has('fast_or_deep_breathing')) raise('urgent', 'Fast or deep breathing');
  if (g !== undefined && g < 54) raise('emergency', 'Dangerously low blood sugar');
  else if (g !== undefined && g < 70) raise('urgent', 'Low blood sugar');
  if (g !== undefined && g >= 300) raise(has('repeated_vomiting') ? 'emergency' : 'urgent', 'Very high blood sugar');
  else if (g !== undefined && g >= 200) raise('soon', i.knownDiabetes ? 'High blood sugar: treatment needs a review' : 'High blood sugar: needs a confirming test');
  else if (g !== undefined && g >= 140) raise('soon', i.knownDiabetes ? 'Raised blood sugar' : 'Raised blood sugar: needs a fasting test');
  if (i.pregnant && g !== undefined && g >= 140) raise('urgent', 'Raised blood sugar in pregnancy');
  if (has('foot_wound') && FOLLOW_UP.foot_wound!.some(answer)) raise('emergency', 'Foot wound with a danger sign: hospital today');
  else if (has('foot_wound') && (i.knownDiabetes || (g ?? 0) >= 200)) raise('urgent', 'Foot wound with diabetes');
  // These can be the first sign of diabetes nobody knows about, so they must never end as "healthy advice".
  else if (has('foot_wound')) raise('soon', 'Foot wound: needs wound care and a glucose test');
  if (has('repeated_vomiting') && answer('cannot_keep_water')) raise('emergency', 'Cannot keep water down: hospital today');
  else if (has('repeated_vomiting') && i.knownDiabetes) raise('urgent', 'Repeated vomiting in a person with diabetes');
  else if (has('repeated_vomiting')) raise('soon', 'Repeated vomiting: needs a check-up and a glucose test');
  if (unanswered.length && urgency !== 'emergency') raise('urgent', 'Danger signs were not all checked');
  if (has('blurred_vision')) raise('soon', 'Blurred vision');
  if (has('numb_feet')) raise('soon', 'Numb feet');

  const classic = CLASSIC.filter(has);
  if (g === undefined && !i.knownDiabetes && (classic.length || rapid.atRisk)) {
    if (classic.length) raise('soon', 'Common diabetes symptoms: needs a glucose test');
    if (rapid.atRisk) raise('soon', `RAPID risk score ${rapid.score}: at risk`);
    actions.add('glucose_test');
  }
  if (g === undefined && (i.knownDiabetes || urgency !== 'routine' || rapid.atRisk === null)) actions.add('glucose_test');
  if (i.knownDiabetes || (g ?? 0) >= 200 || has('blurred_vision')) actions.add('eye_check');

  if (urgency === 'emergency') actions.add('go_to_hospital_now');
  else if (urgency === 'urgent' || (g ?? 0) >= 140 || ['blurred_vision', 'numb_feet', 'foot_wound', 'repeated_vomiting', 'fever'].some((s) => has(s as Symptom))) actions.add('see_doctor');
  if (!actions.size) actions.add('healthy_advice');

  const reasons = found.sort((a, b) => URGENCY_RANK[a.u] - URGENCY_RANK[b.u]).map((f) => f.reason); // Most serious first.
  return {
    urgency, reasons, rapid, unanswered,
    // In an emergency nothing should compete with "go now".
    actions: urgency === 'emergency' ? ['go_to_hospital_now'] : [...actions],
    rulesVersion: RULES_VERSION,
    clinicallyApproved: CLINICALLY_APPROVED,
    notice: 'This is not a diagnosis. A low score does not mean the person is healthy.',
  };
}
