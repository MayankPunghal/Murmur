// IndexedDB: books, chapter texts, rendered audio, listening progress.
const NAME = 'murmur-v1';
let _db;
export function open() {
  if (_db) return _db;
  _db = new Promise((res, rej) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('books', { keyPath: 'id' });
      d.createObjectStore('texts');       // `${book}:${ch}` -> paras[]
      d.createObjectStore('audio');       // `${book}:${ch}:${seg}:${sig}` -> ArrayBuffer(Int16)
      d.createObjectStore('audioMeta');   // same key -> {d: seconds, b: bytes}
      d.createObjectStore('progress', { keyPath: 'bookId' });
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return _db;
}
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
async function store(name, mode = 'readonly') { const d = await open(); return d.transaction(name, mode).objectStore(name); }

export const get = async (s, k) => wrap((await store(s)).get(k));
export const put = async (s, v, k) => wrap((await store(s, 'readwrite')).put(v, k));
export const del = async (s, k) => wrap((await store(s, 'readwrite')).delete(k));
export const all = async (s) => wrap((await store(s)).getAll());
export const range = (prefix) => IDBKeyRange.bound(prefix, prefix + '￿');
export const allInRange = async (s, prefix) => wrap((await store(s)).getAll(range(prefix)));
export const keysInRange = async (s, prefix) => wrap((await store(s)).getAllKeys(range(prefix)));

/** All audioMeta rows for a chapter: Map(key -> {d,b}) */
export async function chapterAudioMeta(bookId, ch) {
  const prefix = `${bookId}:${ch}:`;
  const s = await store('audioMeta');
  const keys = await wrap(s.getAllKeys(range(prefix)));
  const vals = await wrap(s.getAll(range(prefix)));
  const m = new Map();
  keys.forEach((k, i) => m.set(k, vals[i]));
  return m;
}
export async function putAudio(key, buf, d) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(['audio', 'audioMeta'], 'readwrite');
    tx.objectStore('audio').put(buf, key);
    tx.objectStore('audioMeta').put({ d, b: buf.byteLength }, key);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
export const getAudio = (key) => get('audio', key);

export async function deleteRange(storeNames, prefix) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(storeNames, 'readwrite');
    for (const n of storeNames) tx.objectStore(n).delete(range(prefix));
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
export async function deleteBook(id) {
  const db = await open();
  await new Promise((res, rej) => {
    const tx = db.transaction(['books', 'texts', 'audio', 'audioMeta', 'progress'], 'readwrite');
    tx.objectStore('books').delete(id);
    tx.objectStore('progress').delete(id);
    for (const n of ['texts', 'audio', 'audioMeta']) tx.objectStore(n).delete(range(id + ':'));
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
/** Remove audio for a book that no longer matches given sig set (stale renders). */
export async function purgeAudio(bookId, keepKeys) {
  const keys = await keysInRange('audioMeta', bookId + ':');
  const db = await open();
  const keep = new Set(keepKeys);
  await new Promise((res, rej) => {
    const tx = db.transaction(['audio', 'audioMeta'], 'readwrite');
    for (const k of keys) if (!keep.has(k)) { tx.objectStore('audio').delete(k); tx.objectStore('audioMeta').delete(k); }
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
export async function bookAudioBytes(bookId) {
  const s = await store('audioMeta');
  const vals = await wrap(s.getAll(range(bookId + ':')));
  return vals.reduce((n, v) => n + (v.b || 0), 0);
}
export async function totalAudioBytes() {
  const s = await store('audioMeta');
  const vals = await wrap(s.getAll());
  return vals.reduce((n, v) => n + (v.b || 0), 0);
}
export const kvGet = (k) => get('kv', k);
export const kvSet = (k, v) => put('kv', v, k);
export async function persist() { try { return await navigator.storage?.persist?.(); } catch { return false; } }
