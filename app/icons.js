// Symptom pictures, 64 x 64. Dark lines draw the body, red (class "r" line, "f" fill) marks the trouble.
const eye = '<path d="M6 32C14 19 23 14 32 14s18 5 26 18C50 45 41 50 32 50S14 45 6 32Z"/>';
const foot = '<path d="M22 6v22c0 8-10 12-10 21 0 5 4 8 9 8h28c5 0 7-3 7-6 0-6-7-7-12-10-5-3-7-7-7-13V6"/>';
export const ICONS = {
  unconscious_or_confused: '<circle cx="14" cy="40" r="7"/><path d="M21 42h22l14 8M27 42l7 10M6 54h52"/><path class="r" d="M24 24h7l-7 8h7M38 10h10L38 21h10"/>',
  seizure: '<circle cx="14" cy="42" r="7"/><path d="M21 44l9-5 8 8 8-8 11 9M6 56h52"/><path class="r" d="M22 28l5-8 5 8 5-8 5 8 5-8M28 12l4-6 4 6"/>',
  fast_or_deep_breathing: '<path d="M32 6v20M32 26l-8 7M32 26l8 7"/><path class="r" d="M25 20c-9 3-15 15-15 28 0 7 5 8 9 6 4-2 6-4 6-9ZM39 20c9 3 15 15 15 28 0 7-5 8-9 6-4-2-6-4-6-9Z"/>',
  repeated_vomiting: '<path d="M14 58V46c-5-4-8-9-8-16C6 18 15 9 26 9c10 0 17 6 18 15l4 8-5 1v3M27 58V48h8"/><circle cx="33" cy="24" r="1.5"/><path class="r" d="M44 40c6 1 9 6 9 14M39 43c4 2 6 6 6 12"/>',
  chest_pain: '<circle cx="32" cy="12" r="8"/><path d="M10 58V40c0-9 6-14 14-14h16c8 0 14 5 14 14v18M19 58V44M45 58V44"/><path class="r" d="M38 34l1.500 5.500L45 38l-4 4 4 4-5.500-1.500L38 50l-1.500-5.500L31 46l4-4-4-4 5.500 1.500Z"/>',
  one_sided_weakness: '<path d="M32 4a7 7 0 0 0 0 14M32 22H22l-6 18M26 22v36M32 40v-18"/><path class="r" d="M32 4a7 7 0 0 1 0 14M32 22h8l4 22v8M38 22v20l5 16M32 40l1 0"/>',
  sudden_vision_loss: eye + '<circle cx="32" cy="32" r="8"/><path class="r" d="M12 56L52 8"/>',
  foot_wound: foot + '<ellipse class="f" cx="33" cy="45" rx="8" ry="5"/><path class="r" d="M33 34v-4M43 38l3-3M23 38l-3-3"/>',
  fever: '<path d="M25 38V12a7 7 0 0 1 14 0v26a12 12 0 1 1-14 0Z"/><circle class="f" cx="32" cy="48" r="6"/><path class="r" d="M32 44V18M47 14h8M47 24h8M47 34h5"/>',
  blurred_vision: '<g stroke-dasharray="3 4">' + eye + '</g><circle cx="32" cy="32" r="8" stroke-dasharray="3 4"/><path class="r" d="M4 12c5-5 9 5 14 0s9 5 14 0 9 5 14 0 9 5 14 0M4 54c5-5 9 5 14 0s9 5 14 0 9 5 14 0 9 5 14 0"/>',
  very_thirsty: '<path d="M14 22l5 36h26l5-36Z"/><path d="M17 40h30"/><path class="r" d="M32 4c-4 5-6 7-6 10a6 6 0 0 0 12 0c0-3-2-5-6-10ZM25 50h14"/>',
  frequent_urination: '<path d="M16 8h10v22H16ZM16 30h34c0 10-6 15-14 16v12H20V44c-3-3-4-8-4-14Z"/><path class="r" d="M38 20a9 9 0 0 1 16-5M56 8v8h-8M56 20a9 9 0 0 1-8 6"/>',
  weight_loss: '<rect x="8" y="38" width="48" height="20" rx="4"/><path d="M22 46a10 10 0 0 1 20 0M32 46l4-5"/><path class="r" d="M32 4v24M22 19l10 10 10-10"/>',
  tiredness: '<path d="M10 30v28M10 44h26v14M36 44V30"/><circle cx="42" cy="18" r="7"/><path d="M36 22c-8 1-13 6-14 16v6h18l4 14"/><path class="r" d="M52 34v8M58 30v8M54 6l-3 4M60 12l-4 2"/>',
  numb_feet: foot + '<path class="r" d="M19 50h1M27 50h1M35 50h1M43 50h1M50 50h1M23 43h1M31 43h1M39 43h1M28 35h1M34 35h1" stroke-width="5"/>',
};
export const svg = (name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
};
