import { FOLLOW_UP, FROM_SERVER, T } from './i18n.js';
import { ICONS, svg } from './icons.js';

const root = document.getElementById('app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v))) };
let me = store.get('user'), token = store.get('token'), lang = store.get('lang') ?? 'ur';
let draft = null; // The check being filled in. Kept in memory only, so nothing about a patient stays on the phone.
let alerts = [];
const snoozed = new Map();

// ---- Small helpers
const t = (k) => T[k]?.[lang === 'ur' ? 1 : 0] ?? k;
const said = (text) => (lang !== 'ur' ? text : text.split('; ').map((s) => FROM_SERVER[s] ?? s.replace(/^RAPID risk score (\d+): at risk$/, 'شوگر کا خطرہ: RAPID سکور $1')).join('، '));
/** h('button.primary', { onclick }, 'Text'). Text is always set as text, never as HTML. */
function h(spec, props, ...kids) {
  if (props && (props.nodeType || typeof props !== 'object' || Array.isArray(props))) { kids.unshift(props); props = null; }
  const [tag, ...classes] = spec.split('.'), el = document.createElement(tag || 'div');
  el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}
const uuid = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join(''); return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join('-'); };
const ltr = (text) => h('bdi.num', { dir: 'ltr' }, String(text));
const date = (iso, time = true) => ltr(new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(time && { hour: '2-digit', minute: '2-digit' }) }));
const tel = (cls, number, label) => h(`a.button.${cls}`, { href: `tel:${number}` }, label);

async function api(method, path, body) {
  let r;
  try {
    const form = body instanceof FormData;
    r = await fetch(path, { method, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
  } catch { throw new Error(t('offline')); }
  if (r.status === 401 && token) { signedOut(); throw new Error(said('Please sign in.')); }
  if (r.headers.get('content-type')?.startsWith('image/')) return r.blob();
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error([said(data.error ?? 'Something went wrong on the server.'), ...(data.fields ?? []).map((f) => f.message)].join(' '));
  return data;
}
/** A button that can't be pressed twice, and shows any error right under itself. */
function act(cls, label, run) {
  const err = h('p.error', { role: 'alert' }), b = h(`button${cls}`, { type: 'button', onclick: async () => {
    b.disabled = true; err.textContent = '';
    try { await run(); } catch (e) { err.textContent = e.message; } finally { b.disabled = false; }
  } }, label);
  return h('div.act', b, err);
}
function choices(value, options, set) {
  const row = h('div.choices', { role: 'group' }, options.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => {
    for (const b of row.children) b.setAttribute('aria-pressed', 'false');
    e.currentTarget.setAttribute('aria-pressed', 'true'); set(v);
  } }, label)));
  return row;
}
const field = (label, input, hint) => h('label.field', h('span', label, hint && h('small', hint)), input);
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

// ---- Frame around every page
function page(title, ...content) {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr'; document.title = title;
  root.replaceChildren(
    h('header.bar', h('button.brand', { type: 'button', onclick: () => go('#/') }, t('appName')),
      h('button.quiet', { type: 'button', lang: lang === 'ur' ? 'en' : 'ur', onclick: () => { lang = lang === 'ur' ? 'en' : 'ur'; store.set('lang', lang); route(); } }, lang === 'ur' ? 'English' : 'اردو'),
      me && h('button.quiet', { type: 'button', onclick: async () => { await api('POST', '/auth/logout').catch(() => {}); signedOut(); } }, t('signOut'))),
    h('p.demo', t('demo')), h('div.banner-slot'),
    h('main', h('h1', { tabindex: '-1' }, title), ...content));
  drawBanner();
  scrollTo(0, 0);
}
function signedOut() { token = me = null; draft = null; alerts = []; store.set('token', null); store.set('user', null); document.querySelector('dialog.alarm')?.remove(); go('#/'); }

function tape(urgency, big) {
  return h(`div.tape${big ? '.big' : ''}`, { role: 'img', 'aria-label': t(`u_${urgency}`) }, ['routine', 'soon', 'urgent', 'emergency'].map((u) =>
    h(`div.band.${u}${u === urgency ? '.here' : ''}`, big && u === urgency && h('span', t(`u_${u}`)))));
}

// ---- Red alert
async function checkAlerts() {
  if (!token || me?.role === 'admin') return;
  try { alerts = await api('GET', '/alerts'); } catch { return; }
  drawBanner();
  const next = alerts.find((a) => (me.role === 'doctor' ? a.overdue && !a.handledAt : me.role === 'lhw' && (!a.onTheWayAt || a.overdue)) && !((snoozed.get(a.id) ?? 0) > Date.now()));
  if (next && !document.querySelector('dialog[open]')) alarm(next);
}
function drawBanner() {
  document.querySelector('.banner-slot')?.replaceChildren(...(alerts.length ? [h('button.banner', { type: 'button', onclick: () => alarm(alerts[0]) }, ltr(alerts.length), ' ', t('emergencies'))] : []));
}
function alarm(a) {
  document.querySelector('dialog.alarm')?.remove();
  const shut = () => { d.close(); d.remove(); };
  const progress = (step) => async () => { await api('POST', `/referrals/${a.id}/progress`, { step }); if (step === 'hospital_told') { a.replacedBooking.hospitalToldAt = new Date().toISOString(); shut(); alarm(a); } else { shut(); await checkAlerts(); route(); } };
  const doctor = me.role === 'doctor', old = a.replacedBooking;
  const d = h('dialog.alarm', { 'aria-labelledby': 'alarm-title' },
    h('h2', { id: 'alarm-title' }, doctor && a.overdue ? t('notConfirmed') : t('goNow')),
    h('p.who', a.patientName && h('b', a.patientName), ' ', ltr(a.patientCode)),
    h('p', said(a.reason)),
    a.minutesWaiting > 0 && h('p', ltr(a.minutesWaiting), ' ', t('minutes'), a.onTheWayAt && ` · ${t('onTheWay')}`),
    doctor ? [a.workerPhone && tel('call', a.workerPhone, [t('callWorker'), ' ', ltr(a.workerPhone)]), a.patientPhone && tel('outline', a.patientPhone, [t('callPatient'), ' ', ltr(a.patientPhone)])]
      : [tel('call', '1122', t('call1122')), tel('outline', '115', t('call115'))],
    old && !old.hospitalToldAt && h('div.old-booking', h('b', t('oldBooking')), h('p', old.place, ' · ', date(old.appointmentAt)), act('.outline', t('told'), progress('hospital_told'))),
    h('div.steps', doctor ? !a.handledAt && act('.outline', t('handling'), progress('handled')) : !a.onTheWayAt && act('.outline', t('left'), progress('on_the_way')),
      act('.outline', t('arrived'), async () => { await api('POST', `/referrals/${a.id}/close`, { seen: true }); shut(); await checkAlerts(); route(); })),
    h('button.link', { type: 'button', onclick: () => { snoozed.set(a.id, Date.now() + 5 * 60_000); shut(); checkAlerts(); } }, t('hide5')));
  d.addEventListener('cancel', () => snoozed.set(a.id, Date.now() + 5 * 60_000));
  document.body.append(d); d.showModal(); navigator.vibrate?.([400, 200, 400]);
}
setInterval(checkAlerts, 60_000);

// ---- Sign in
function signIn() {
  const phone = h('input', { type: 'tel', autocomplete: 'username', dir: 'ltr', required: true }), password = h('input', { type: 'password', autocomplete: 'current-password', dir: 'ltr', required: true });
  const button = act('.primary', t('signIn'), async () => {
    const r = await api('POST', '/auth/login', { phone: phone.value.trim(), password: password.value });
    token = r.token; me = r.user; store.set('token', token); store.set('user', me); await checkAlerts(); route();
  });
  page(t('appName'), h('form.narrow', { onsubmit: (e) => { e.preventDefault(); button.querySelector('button').click(); } }, field(t('phone'), phone), field(t('password'), password), button));
  button.querySelector('button').type = 'submit'; button.querySelector('button').addEventListener('click', (e) => e.preventDefault());
}

// ---- Home
const personName = (p) => (p?.name ? [h('b', p.name), ' '] : null);
async function home() {
  if (me.role === 'admin') return page(t('home'), h('p', t('noScreens')));
  const doctor = me.role === 'doctor';
  const [referrals, patients, photos] = await Promise.all([api('GET', '/referrals'), api('GET', '/patients?limit=50'), doctor ? api('GET', '/eye-photos/to-review') : []]);
  const names = new Map(patients.map((p) => [p.id, p]));
  const code = h('input', { type: 'text', dir: 'ltr', placeholder: 'P-XXXXXX', maxlength: 12, 'aria-label': t('findCode') });
  const find = act('.outline', t('find'), async () => { const [p] = await api('GET', `/patients?code=${encodeURIComponent(code.value.trim())}`); if (!p || !code.value.trim()) throw new Error(t('notFound')); go(`#/patient/${p.id}`); });
  const row = (p) => h('li', h('a.row', { href: `#/patient/${p.id}` }, h('span.row-main', personName(p), ltr(p.code)), h('span', t(p.sex === 'female' ? 'woman' : 'man'), ' ', ltr(new Date().getFullYear() - p.birthYear))));
  const list = h('ul.list', patients.map(row));
  const more = patients.length === 50 && act('.outline', t('more'), async () => { const next = await api('GET', `/patients?limit=50&offset=${list.children.length}`); list.append(...next.map(row)); if (next.length < 50) more.remove(); });
  const waiting = new Map(); for (const p of photos) waiting.set(p.patientId, [...(waiting.get(p.patientId) ?? []), p]);
  page(t(doctor ? 'photosToReview' : 'home'),
    doctor && (waiting.size ? h('ul.list', [...waiting].map(([id, list]) => h('li', h('a.row', { href: `#/patient/${id}` },
      h('span.row-main', personName(names.get(id)), ltr(names.get(id)?.code ?? id.slice(0, 8))), h('span', ltr(list.length), ' ', t('photosWaiting')), list.some((p) => p.outcome.startsWith('refer')) && h('span.flag', t('flagged')))))) : h('p.empty', t('noPhotosToReview'))),
    !doctor && h('button.primary.start', { type: 'button', onclick: () => { draft = newDraft(); go('#/check'); } }, t('newCheck')),
    h('section', h('h2', t('followUp')), referrals.length ? h('ul.list', referrals.map((r) => h('li', h('a.row', { href: `#/patient/${r.patientId}` }, tape(r.urgency),
      h('span.row-main', personName(names.get(r.patientId)), ltr(r.patientCode), h('small', said(r.reason.split('; ')[0]))), h('span', r.urgency === 'emergency' && r.onTheWayAt ? t('onTheWay') : r.status === 'booked' ? date(r.appointmentAt, false) : t(r.urgency === 'emergency' ? 'u_emergency' : 's_open')))))) : h('p.empty', t('noFollowUp'))),
    h('section', h('h2', t('allPatients')), h('div.find', code, find), patients.length ? list : h('p.empty', t('noPatients')), more));
}

// ---- A check: person, pictures, questions, result
const newDraft = (patient) => ({ step: patient ? 'symptoms' : 'person', patient: patient ?? null, person: { id: uuid() }, triageId: uuid(), symptoms: new Set(), heard: new Set(), checks: {}, facts: {}, result: null });
function check() {
  if (!draft) return go('#/');
  ({ person: stepPerson, symptoms: stepSymptoms, questions: stepQuestions, result: stepResult })[draft.step]();
}
const step = (s) => { draft.step = s; check(); };
const backTo = (run) => h('button.link', { type: 'button', onclick: run }, t('back'));

function stepPerson() {
  const p = draft.person;
  const input = (k, props) => h('input', { ...props, value: p[k] ?? '', oninput: (e) => { p[k] = e.target.value; } });
  page(t('who'), h('div.form',
    field(t('name'), input('name', { type: 'text', maxlength: 120, autocomplete: 'off' })),
    field(t('patientPhone'), input('phone', { type: 'tel', dir: 'ltr', autocomplete: 'off', placeholder: '03001234567' }), t('optional')),
    field(t('age'), input('age', { type: 'number', inputmode: 'numeric', min: 1, max: 120, dir: 'ltr' })),
    h('div.field', h('span', t('sex')), choices(p.sex, [['female', t('woman')], ['male', t('man')]], (v) => { p.sex = v; })),
    h('div.field', h('span', t('known')), choices(p.known, [[true, t('yes')], [false, t('no')]], (v) => { p.known = v; })),
    h('label.tick', h('input', { type: 'checkbox', checked: !!p.consent, onchange: (e) => { p.consent = e.target.checked; } }), h('span', t('consent'))),
    act('.primary', t('next'), async () => {
      const age = Number(p.age);
      if (!p.name?.trim() || !(age > 0 && age <= 120) || !p.sex || p.known === undefined || !p.consent) throw new Error(said('Please check the form.'));
      draft.patient = await api('POST', '/patients', { id: p.id, name: p.name.trim(), ...(p.phone?.trim() && { phone: p.phone.replace(/[\s-]/g, '') }), birthYear: new Date().getFullYear() - age, sex: p.sex, knownDiabetes: p.known, consentCare: true });
      step('symptoms');
    })), backTo(() => go('#/')));
}

function stepSymptoms() {
  const count = h('span'), note = h('p.hint', { role: 'status' });
  const refresh = () => { count.replaceChildren(...(draft.symptoms.size ? [t('next'), ' · ', ltr(draft.symptoms.size), ' ', t('chosen')] : [t('noProblem')])); };
  const grid = h('div.pictures', Object.keys(ICONS).map((s) => h('button.picture', { type: 'button', 'data-s': s, 'aria-pressed': String(draft.symptoms.has(s)), onclick: (e) => {
    const on = !draft.symptoms.delete(s); if (on) draft.symptoms.add(s);
    e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.classList.remove('heard'); draft.heard.delete(s); refresh();
  } }, svg(s), h('span', t(s)))));
  const mark = () => { for (const b of grid.children) b.classList.toggle('heard', draft.heard.has(b.dataset.s) && !draft.symptoms.has(b.dataset.s)); };
  const words = h('textarea', { rows: 2, maxlength: 2000, placeholder: t('sayHint'), 'aria-label': t('say') });
  refresh(); mark();
  page(t('what'), h('p.hint', t('whatHelp')), grid,
    h('details.say', h('summary', t('say')), words, act('.outline', t('find'), async () => {
      if (!words.value.trim()) return;
      const { suggestions } = await api('POST', '/voice/symptoms', { transcript: words.value });
      draft.heard = new Set(suggestions.filter((s) => !s.maybeNegated).map((s) => s.symptom)); mark();
      note.textContent = t(draft.heard.size ? 'heard' : 'heardNone'); grid.querySelector('.heard')?.scrollIntoView({ block: 'center' });
    }), note),
    h('div.foot', h('button.primary', { type: 'button', onclick: () => {
      if (draft.heard.size) { note.textContent = t('heard'); grid.querySelector('.heard')?.scrollIntoView({ block: 'center' }); draft.heard.clear(); return; } // Ask once more about unconfirmed suggestions.
      step('questions');
    } }, count)), backTo(() => go(`#/patient/${draft.patient.id}`)));
}

function stepQuestions() {
  const asked = [...new Set([...draft.symptoms].flatMap((s) => FOLLOW_UP[s] ?? []))].filter((c) => !(c === 'fever' && draft.symptoms.has('fever')));
  const { facts: f, checks: c, patient: p } = draft, age = new Date().getFullYear() - p.birthYear;
  const three = [[true, t('yes')], [false, t('no')], ['unsure', t('unsure')]];
  const number = (k, label, min, max) => field(label, h('input', { type: 'number', inputmode: 'numeric', min, max, dir: 'ltr', value: f[k] ?? '', oninput: (e) => { f[k] = e.target.value; } }), t('optional'));
  page(t(asked.length ? 'danger' : 'moreFacts'),
    asked.length > 0 && h('div.form.danger', asked.map((q) => h('div.field', h('span', t(`q_${q}`)), choices(c[q], three, (v) => { c[q] = v; })))),
    asked.length > 0 && h('h2', t('moreFacts')),
    h('div.form', number('glucoseMgDl', t('glucose'), 10, 1000), number('waistCm', t('waist'), 40, 200),
      h('div.field', h('span', t('family')), choices(f.familyHistory, three, (v) => { f.familyHistory = v; })),
      p.sex === 'female' && age >= 12 && age <= 55 && h('div.field', h('span', t('pregnant')), choices(f.pregnant, three, (v) => { f.pregnant = v; })),
      act('.primary', t('seeResult'), async () => {
        if (asked.some((q) => c[q] === undefined) || f.familyHistory === undefined) throw new Error(t('answerAll'));
        // "Not sure" is left out, and the server treats it as "not checked".
        const known = (o, keys) => Object.fromEntries(keys.filter((k) => typeof o[k] === 'boolean').map((k) => [k, o[k]]));
        const numbers = Object.fromEntries(['glucoseMgDl', 'waistCm'].filter((k) => f[k]).map((k) => [k, Number(f[k])]));
        draft.result = await api('POST', `/patients/${p.id}/triage`, { id: draft.triageId, symptoms: [...draft.symptoms], checks: known(c, asked), ...known(f, ['familyHistory', 'pregnant']), ...numbers, symptomsConfirmed: true });
        step('result'); await checkAlerts();
      })), backTo(() => step('symptoms')));
}

function stepResult() {
  const r = draft.result, p = draft.patient;
  page(t('result'), tape(r.urgency, true), h('p.who', personName(p), ltr(p.code)),
    r.reasons.length > 0 && h('section', h('h2', t('why')), h('ul.plain', r.reasons.map((x) => h('li', said(x))))),
    h('section', h('h2', t('todo')), h('ul.plain.todo', r.actions.map((a) => h('li', t(`a_${a}`))))),
    h('p.hint', t('notDiagnosis')),
    h('button.primary', { type: 'button', onclick: () => go(`#/patient/${p.id}`) }, t('openPatient')));
}

// ---- One patient
async function patient(id) {
  const p = await api('GET', `/patients/${id}`), doctor = me.role === 'doctor', reload = async () => { await checkAlerts(); await patient(id); };
  const active = p.referrals.find((r) => r.status === 'open' || r.status === 'booked');
  page(p.name ?? p.code, h('p.who', ltr(p.code), ' · ', t(p.sex === 'female' ? 'woman' : 'man'), ' ', ltr(new Date().getFullYear() - p.birthYear), p.phone && [' · ', h('a', { href: `tel:${p.phone}` }, ltr(p.phone))]),
    !doctor && h('button.primary', { type: 'button', onclick: () => { draft = newDraft(p); go('#/check'); } }, t('checkAgain')),
    h('section', h('h2', t('referral')), active ? visit(active, reload) : h('p.empty', p.referrals[0] ? [t(`s_${p.referrals[0].status}`), ' · ', date(p.referrals[0].createdAt, false)] : t('noReferral'))),
    h('section', h('h2', t('eyes')), eyes(p, reload)),
    p.triages.length > 0 && h('section', h('h2', t('history')), h('ul.list', p.triages.map((x) => h('li.row', tape(x.urgency), h('span.row-main', date(x.createdAt), h('small', x.reasons.length ? said(x.reasons.join('; ')) : t('noProblem'))))))));
  if (doctor && p.canCancelReferral) askCancel(p, reload);
}

function visit(r, reload) {
  const when = h('input', { type: 'datetime-local', dir: 'ltr' }), place = h('input', { type: 'text', maxlength: 200, value: r.place ?? '' });
  const why = h('select', ['cost', 'transport', 'family_permission', 'long_wait', 'no_trust', 'moved_away', 'refused', 'other'].map((b) => h('option', { value: b }, t(`b_${b}`))));
  const close = (body) => async () => { await api('POST', `/referrals/${r.id}/close`, body()); await reload(); };
  return h('div.card', tape(r.urgency, true), h('p', said(r.reason)), r.status === 'booked' && h('p', h('b', t('s_booked')), ': ', r.place, ' · ', date(r.appointmentAt)),
    r.urgency === 'emergency' ? h('button.alert', { type: 'button', onclick: async () => { await checkAlerts(); const a = alerts.find((x) => x.id === r.id); if (a) alarm(a); } }, t('goNow'))
      : h('details', { open: r.status === 'open' }, h('summary', t('when')), h('div.form', field(t('place'), place), field(t('when'), when), act('.primary', t('book'), async () => {
        if (!when.value || !place.value.trim()) throw new Error(said('Please check the form.'));
        await api('POST', `/referrals/${r.id}/book`, { place: place.value.trim(), appointmentAt: new Date(when.value).toISOString() }); await reload();
      }))),
    act('.outline', t('seen'), close(() => ({ seen: true }))),
    h('details', h('summary', t('didNotGo')), h('div.form', field(t('reason'), why), act('.outline', t('done'), close(() => ({ seen: false, barrier: why.value }))))));
}

// Right eye on the left, as eye doctors read it. This order stays the same in Urdu.
function eyes(p, reload) {
  return h('div.eyes', { dir: 'ltr' }, ['right', 'left'].map((side) => {
    const [latest, ...older] = p.eyePhotos.filter((e) => e.eye === side);
    const undecided = older.filter((e) => e.doctorDecision !== 'no_refer' && (e.needsReview || e.outcome.startsWith('refer')));
    return h('div.eye', { dir: lang === 'ur' ? 'rtl' : 'ltr' }, h('h3', t(side === 'left' ? 'leftEye' : 'right')),
      latest ? photo(latest, reload) : h('div.no-photo', t('noPhoto')),
      undecided.map((e) => [h('p.hint', t('older')), photo(e, reload)]),
      me.role !== 'lhw' && addPhoto(p, side, reload));
  }));
}

function photo(e, reload) {
  const fig = h('figure.photo'), state = e.doctorDecision ?? null;
  if (me.role !== 'lhw') {
    const img = h('img', { alt: t(e.eye === 'left' ? 'leftEye' : 'right') }), urls = {};
    const show = async (kind) => { urls[kind] ??= URL.createObjectURL(await api('GET', `/eye-photos/${e.id}/${kind}`)); img.src = urls[kind]; };
    fig.append(h('button.zoom', { type: 'button', 'aria-label': t('showPhoto'), onclick: () => { const d = h('dialog.zoomed', { onclick: () => { d.close(); d.remove(); } }, h('img', { src: img.src, alt: img.alt }), h('button.outline', { type: 'button' }, t('close'))); document.body.append(d); d.showModal(); } }, img));
    show('image').catch((x) => fig.append(h('p.error', x.message)));
    if (e.hasHeatmap) { let heat = false; const b = h('button.link', { type: 'button', onclick: async () => { heat = !heat; await show(heat ? 'heatmap' : 'image'); b.textContent = t(heat ? 'showPhoto' : 'showHeat'); } }, t('showHeat')); fig.append(b); }
  }
  fig.append(h('figcaption', h(`span.outcome.${e.outcome}`, t(`o_${e.outcome}`)), state && h(`span.outcome.doctor.${state}`, t(`d_${state}`)), h('small', date(e.createdAt))));
  if (me.role === 'doctor') {
    const decide = (decision) => async () => { await api('POST', `/eye-photos/${e.id}/review`, { decision }); await reload(); };
    fig.append(h('div.decide', [['no_refer', 'clearEye', 'clear'], ['refer', 'referEye', 'refer'], ['retake', 'retakeEye', 'outline']].map(([d, label, cls]) => act(`.${cls}${state === d ? '.picked' : ''}`, t(label), decide(d)))));
  }
  return fig;
}

function addPhoto(p, side, reload) {
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png', 'aria-label': t('addPhoto') }), camera = h('input', { type: 'text', maxlength: 80, value: store.get('camera') ?? '' }), drops = h('input', { type: 'checkbox' });
  return h('details.add', h('summary', t('addPhoto')), h('div.form', field(t('camera'), camera), h('label.tick', drops, h('span', t('dilated'))), file, act('.primary', t('addPhoto'), async () => {
    if (!file.files[0] || !camera.value.trim()) throw new Error(said('Please check the form.'));
    store.set('camera', camera.value.trim());
    const form = new FormData(); form.append('eye', side); form.append('camera', camera.value.trim()); form.append('dilated', String(drops.checked)); form.append('photo', file.files[0]);
    await api('POST', `/patients/${p.id}/eye-photos`, form); await reload();
  })));
}

/** The server never cancels a visit by itself. The doctor is asked, and told when one eye has no photo. */
function askCancel(p, reload) {
  const both = new Set(p.eyePhotos.filter((e) => e.doctorDecision === 'no_refer').map((e) => e.eye)).size === 2;
  const shut = () => { d.close(); d.remove(); };
  const d = h('dialog.ask', { 'aria-labelledby': 'ask-title' }, h('h2', { id: 'ask-title' }, t(both ? 'cancelTitle' : 'cancelTitleOne')), h('p', t(both ? 'cancelText' : 'cancelTextOne')),
    h('div.steps', h(`button.${both ? 'outline' : 'primary'}`, { type: 'button', onclick: shut }, t('cancelNo')), act(both ? '.primary' : '.outline', t('cancelYes'), async () => { await api('POST', `/referrals/${p.canCancelReferral}/cancel`); shut(); await reload(); })));
  document.body.append(d); d.showModal();
}

// ---- Pages
async function route() {
  if (!token) return signIn();
  const [, name, id] = location.hash.split('/');
  try {
    if (name === 'check') check(); else if (name === 'patient' && /^[0-9a-f-]{36}$/.test(id ?? '')) await patient(id); else await home();
  } catch (e) {
    if (token) page(t('home'), h('p.error', { role: 'alert' }, e.message), act('.primary', t('home'), async () => go('#/')));
  }
}
addEventListener('hashchange', () => { document.querySelectorAll('dialog.ask, dialog.zoomed').forEach((d) => d.remove()); route(); });
route(); checkAlerts();
