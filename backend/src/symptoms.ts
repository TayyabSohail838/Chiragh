import type { Symptom } from './triage.ts';

// Finds symptoms in Urdu (or Roman Urdu / English) text produced by speech-to-text.
// It only suggests. The health worker must confirm each symptom on screen before triage.
// DRAFT word list: needs review by Urdu-speaking health workers.
//
// Each pattern is a set of word beginnings that must appear close together, in any order, so
// "سینے درد" also finds "سینے میں بہت شدید درد". A word starting with "=" must match exactly.
const PATTERNS: Record<Symptom, string[]> = {
  unconscious_or_confused: ['=بے ہوش', 'بیہوش', 'ہوش نہیں', 'ہوش کھو', 'بہکی باتیں', 'behosh', '=be hosh', 'hosh nahi', 'unconscious', 'confus', 'faint'],
  seizure: ['دورہ پڑ', 'دورے پڑ', 'جھٹکے', 'مرگی', 'dora par', 'daura par', 'jhatk', 'mirgi', 'seizure', '=fits'],
  fast_or_deep_breathing: ['سانس تیز', 'سانس پھول', 'سانس چڑھ', 'سانس لینے مشکل', 'سانس لینے تکلیف', 'سانس لینے دشواری', 'سانس اکھڑ', 'saans tez', 'saans phool', 'sans phool', 'saans mushkil', 'fast breath', 'breathless', 'short breath'],
  repeated_vomiting: ['الٹی', 'الٹیاں', '=قے', '=ulti', 'ultiy', 'ultia', 'vomit'],
  chest_pain: ['سینے درد', 'سینے تکلیف', 'سینے جکڑ', 'سینے دباو', 'سینے بوجھ', 'سینہ درد', 'چھاتی درد', 'چھاتی تکلیف', 'seene dard', 'seenay dard', 'sine dard', 'chhati dard', 'chest pain', 'chest tight'],
  one_sided_weakness: ['فالج', '=ایک طرف کمزور', '=ایک طرف =سن', '=ایک حصہ =سن', '=ایک حصہ کمزور', 'منہ ٹیڑھا', 'چہرہ ٹیڑھا', '=ایک بازو کمزور', 'falij', 'ek taraf kamzor', 'munh terha', 'stroke', 'one side weak'],
  sudden_vision_loss: ['نظر چلی', 'اچانک نظر', 'اچانک دکھ', 'دکھائی نہیں', 'نظر نہیں آ', 'بینائی چلی', 'بینائی ختم', 'nazar chali', 'nazar nahi', 'dikhai nahi', 'vision loss', 'lost vision', 'cannot see'],
  foot_wound: ['پاوں زخم', 'پیر زخم', 'پیروں زخم', 'ٹانگ زخم', 'پاوں پھوڑا', 'پاوں چھالا', 'paon zakham', 'pair zakham', 'pao zakham', 'foot wound', 'foot ulcer'],
  fever: ['بخار', 'bukhar', 'fever'],
  blurred_vision: ['دھندل', 'نظر کمزور', 'نظر ٹھیک نہیں', 'نظر صاف نہیں', 'dhundl', 'nazar kamzor', 'blur'],
  very_thirsty: ['پیاس', 'pyas', 'piyas', 'thirst'],
  frequent_urination: ['بار پیشاب', 'پیشاب زیادہ', 'پیشاب بہت', 'bar peshab', 'baar peshab', 'peshab zyada', 'frequent urin'],
  weight_loss: ['وزن کم', 'وزن گھٹ', 'وزن گر', 'دبلا', 'دبلی', 'wazan kam', 'weight loss', 'lost weight', 'losing weight'],
  tiredness: ['تھکن', 'تھکاوٹ', 'تھک', 'کمزوری محسوس', 'thakan', 'thakawat', 'tired', 'fatigue'],
  numb_feet: ['پاوں =سن', 'پیر =سن', 'پیروں =سن', 'پاوں جلن', 'پیروں جلن', 'پاوں سنسناہٹ', 'پاوں سوئیاں', 'paon sun', 'paon jalan', 'numb feet', 'feet numb'],
};

const WINDOW = 6; // The words of a pattern must fall within this many words.
const NEGATION_WINDOW = 3; // Patterns containing "not" must be tighter, or they would join unrelated words.
// "Not healing" and "not getting better" mean the problem is there.
const BETTER = new Set(['ٹھیک', 'بہتر', 'theek', 'thik', 'behtar']);
const NOT = new Set(['نہیں', 'نہ', 'nahi', 'nahin', 'nai', 'no', 'not']);

/** Arabic letter forms, vowel marks and joiners vary between keyboards and speech engines. */
export function normalise(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u064B-\u0652\u0670\u0640\u200D-\u200F]/g, '').replace(/\u200C/g, ' ')
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[هۀة]/g, 'ہ').replace(/ؤ/g, 'و')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

const COMPILED = Object.entries(PATTERNS).map(([symptom, list]) => ({
  symptom: symptom as Symptom,
  patterns: list.map((p) => normalise(p).split(' ').map((w) => (w.startsWith('=') ? { text: w.slice(1), exact: true } : { text: w, exact: false }))),
}));

/** Positions of the pattern's words inside one window, or null. */
function locate(words: string[], pattern: { text: string; exact: boolean }[]): number[] | null {
  const span = pattern.some((p) => NOT.has(p.text)) ? NEGATION_WINDOW : WINDOW;
  for (let start = 0; start < words.length; start++) {
    const used: number[] = [];
    for (const p of pattern) {
      let at = -1;
      for (let i = start; i < Math.min(words.length, start + span); i++)
        if (!used.includes(i) && (p.exact ? words[i] === p.text : words[i]!.startsWith(p.text))) { at = i; break; }
      if (at < 0) break;
      used.push(at);
    }
    if (used.length === pattern.length) return used;
  }
  return null;
}

export interface SymptomGuess { symptom: Symptom; heard: string; maybeNegated: boolean }

export function findSymptoms(transcript: string): SymptomGuess[] {
  const out = new Map<Symptom, SymptomGuess>();
  for (const part of normalise(transcript).split(/[۔،.,!?؟;]|\s(?:اور|لیکن|مگر|aur|lekin|and|but)\s/)) {
    const words = part.split(' ').filter(Boolean);
    for (const { symptom, patterns } of COMPILED) {
      for (const pattern of patterns) {
        const at = locate(words, pattern);
        if (!at) continue;
        const first = Math.min(...at), last = Math.max(...at);
        // "Not" counts only when it is right next to the symptom: up to 2 words after it, or before it in English.
        const near = words.slice(Math.max(0, first - 2), first).some((w) => w === 'no' || w === 'not') || words.slice(first, last + 3).some((w, i) => NOT.has(w) && !at.includes(first + i) && !BETTER.has(words[first + i - 1]!));
        const previous = out.get(symptom);
        if (!previous || (previous.maybeNegated && !near)) out.set(symptom, { symptom, heard: part.trim(), maybeNegated: near });
      }
    }
  }
  return [...out.values()];
}
