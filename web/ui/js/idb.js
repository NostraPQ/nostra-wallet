// A tiny key-value store in IndexedDB, for website mode. It holds the locked wallet file (as locked as on desktop),
// the address book, payment labels and account names. Nothing here is a key in the clear.
const DB = 'nostra-wallet', STORE = 'kv';
// The website has no desktop app to sign in to (the desktop store, wallet/app/desktop/idb.js, has).
export const localToken = async () => '';
let opening = null;
const open = () => (opening ??= new Promise((yes, no) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => { r.result.onclose = () => { opening = null; }; yes(r.result); }; // closed by the browser (its data was cleared): opened again next time
  r.onerror = () => { opening = null; no(new Error('This browser won’t let the page save. Private windows often don’t.')); };
}));
const run = async (mode, f) => {
  const db = await open();
  return new Promise((yes, no) => {
    const t = db.transaction(STORE, mode), req = f(t.objectStore(STORE));
    t.oncomplete = () => yes(req?.result);
    t.onerror = t.onabort = () => no(new Error('This browser couldn’t save. It may be out of space.'));
  });
};
export const idbGet = key => run('readonly', s => s.get(key)).then(v => v ?? null);
export const idbSet = (key, value) => run('readwrite', s => s.put(value, key));
export const idbKeys = () => run('readonly', s => s.getAllKeys()).then(k => k ?? []);
export const idbDel = key => run('readwrite', s => s.delete(key));
