// Saves work on the phone so nothing is lost without internet.
// queue: records not sent yet. cache: the last answers from the server, for reading offline.
// Both are encrypted with a key the browser keeps and does not give out. The phone's screen lock is still needed.

// Encryption and offline start need https (or localhost). Without them everything stays in memory, and the app says so.
export const canSave = globalThis.isSecureContext && 'indexedDB' in globalThis && !!globalThis.crypto?.subtle;

let opening;
const open = () => (opening ??= new Promise((ok, no) => {
  const r = indexedDB.open('sugar-eye-check', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('keys'); r.result.createObjectStore('queue', { autoIncrement: true }); r.result.createObjectStore('cache'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { opening = null; no(r.error); };
}));
/** Resolves only after the data is really on disk. */
async function tx(store, mode, work) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' }), r = work(t.objectStore(store));
    t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error);
  });
}

async function key() {
  const old = await tx('keys', 'readonly', (s) => s.get('main'));
  if (old) return old;
  const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await tx('keys', 'readwrite', (s) => s.add(fresh, 'main')).catch(() => {}); // Another tab may have been first.
  return tx('keys', 'readonly', (s) => s.get('main'));
}
async function seal(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(value))) };
}
const unseal = async (box) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, await key(), box.data)));

// ---- Queue. An item: { user, type, patientId, data, view, result, at, error }
let memory = [];
export async function add(item) {
  if (!canSave) { memory.push({ ...item, key: Math.max(0, ...memory.map((m) => m.key)) + 1 }); return; }
  const box = await seal(item);
  await tx('queue', 'readwrite', (s) => s.add(box));
}
/** This worker's unsent records, oldest first. Records of another worker on the same phone stay untouched. */
export async function waiting(user) {
  if (!canSave) return memory.filter((m) => m.user === user);
  const [keys, boxes] = await Promise.all([tx('queue', 'readonly', (s) => s.getAllKeys()), tx('queue', 'readonly', (s) => s.getAll())]);
  const items = await Promise.all(boxes.map(async (box, i) => ({ ...(await unseal(box)), key: keys[i] })));
  return items.filter((m) => m.user === user);
}
export async function remove(k) {
  if (!canSave) { memory = memory.filter((m) => m.key !== k); return; }
  await tx('queue', 'readwrite', (s) => s.delete(k));
}
export async function setError({ key: k, ...item }, error) {
  if (!canSave) { memory = memory.map((m) => (m.key === k ? { ...m, error } : m)); return; }
  const box = await seal({ ...item, error });
  await tx('queue', 'readwrite', (s) => s.put(box, k));
}

// ---- Cache
const cached = new Map();
export async function remember(user, path, value) {
  const entry = { at: new Date().toISOString(), value };
  if (!canSave) { cached.set(`${user} ${path}`, entry); return; }
  const box = await seal(entry);
  await tx('cache', 'readwrite', (s) => s.put(box, `${user} ${path}`));
}
export async function recall(user, path) {
  if (!canSave) return cached.get(`${user} ${path}`) ?? null;
  const box = await tx('cache', 'readonly', (s) => s.get(`${user} ${path}`));
  return box ? unseal(box) : null;
}
/** On sign-out: copies of patient lists go, unsent records stay. */
export async function forget() { cached.clear(); if (canSave) await tx('cache', 'readwrite', (s) => s.clear()); }

if (canSave) {
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {}); // Ask the browser not to clear our data when the phone is full.
}
