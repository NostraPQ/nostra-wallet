// Where the wallet runs. The desktop app keeps the locked wallet file on disk and mines in native threads.
// The website keeps it in this browser and mines in web workers. The screens use the same calls for both.
import { createNode } from '../../core/node.js';
import { webApi } from '../../core/networks.js';
import { WebMiner } from './web-miner.js';
import { idbDel, idbGet, idbSet, localToken } from './idb.js';
import { walletName } from '../../core/accounts.js';

const meta = document.querySelector('meta[name="nostra-mode"]');
export const DESKTOP = meta?.content === 'desktop';
const PLACE = DESKTOP ? 'computer' : 'browser'; // where the wallets are kept, for messages

async function local(path, method = 'GET', body) {
  const r = await fetch(`/local/${path}`, { method, headers: { 'x-nostra-token': await localToken(), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(r.status === 403 ? 'This window isn’t signed in to the wallet app. Close it and open the wallet again from its icon.' : answer.error ?? 'The desktop app refused this.'); e.status = r.status; throw e; }
  return answer;
}

const KEY = 'nostra-wallet-v2', SETTINGS = 'nostra-wallet-settings';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { throw new Error('This browser won’t let the page save. Private windows often don’t.'); } },
};

const WEB_DEFAULTS = { node: '', adapter: 'nostra-v0', autoLock: 10, threads: 0, mineWhen: 'always' };
export const DATA_NAMES = ['book', 'labels', 'accounts', 'network'];
// A wallet file kept by an older version of this page moves from localStorage into IndexedDB once.
async function webVault() {
  let v = await idbGet('vault');
  if (!v && store.get(KEY)) { v = store.get(KEY); await idbSet('vault', v); localStorage.removeItem(KEY); }
  return v;
}
const isWatch = v => v?.type === 'nostra-watch';

// Several wallets in one browser. IndexedDB "nostra-wallet", store "kv", holds:
//   wallets            { v: 1, current, list: [{ id, name, kind: 'keys' | 'watch', address, added }] }
//   vault:<id>         that wallet's locked file exactly as it was made (scrypt + AES-256-GCM), or a watch entry
//   data:<id>:<name>   its account names, address book, payment labels and the network it last used
// Each wallet keeps its own locked file and its own password; nothing is shared between them, and the list holds
// only names and public addresses. A browser from before (one "vault" and plain "data:<name>") moves in once, unchanged.
let moving = null;
const kindOf = v => (isWatch(v) ? 'watch' : 'keys');
const newId = () => `w${Date.now().toString(36)}${Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('')}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function moveIn() {
  const v = await webVault(), w = { v: 1, current: '', list: [] };
  if (v) {
    const id = newId(), data = {};
    await idbSet(`vault:${id}`, v);
    for (const n of DATA_NAMES) { data[n] = await idbGet(`data:${n}`); if (data[n] != null) await idbSet(`data:${id}:${n}`, data[n]); }
    // The old copies go only once the new ones read back the same.
    if (!same(await idbGet(`vault:${id}`), v)) throw new Error(`This ${PLACE} couldn’t move the wallet into the new list. Nothing was changed. Reload to try again.`);
    for (const n of DATA_NAMES) if (data[n] != null && !same(await idbGet(`data:${id}:${n}`), data[n])) throw new Error(`This ${PLACE} couldn’t move the wallet’s names and labels. Nothing was changed. Reload to try again.`);
    w.list.push({ id, name: walletName([], kindOf(v), v.address), kind: kindOf(v), address: v.address, added: v.made ?? Date.now() });
    w.current = id;
  }
  const raced = await idbGet('wallets'); // another tab moved it in first
  if (raced) { if (w.current) await idbDel(`vault:${w.current}`); return raced; }
  await idbSet('wallets', w);
  if (v) { await idbDel('vault'); for (const n of DATA_NAMES) await idbDel(`data:${n}`); }
  return w;
}
// Read fresh each time, so two tabs never write over each other's list.
const shelfNow = async () => (await idbGet('wallets')) ?? (await (moving ??= moveIn().finally(() => { moving = null; })));
const keep = async w => { await idbSet('wallets', w); return w; };
const cur = async () => (await shelfNow()).current;
async function addWallet(vault, name = '') {
  const w = structuredClone(await shelfNow()), kind = kindOf(vault), there = w.list.find(x => x.address === vault.address);
  if (there) {
    // A watched address whose keys arrive becomes the full wallet, under the same name and with the same labels.
    if (there.kind === 'watch' && kind === 'keys') { await idbSet(`vault:${there.id}`, vault); there.kind = 'keys'; w.current = there.id; await keep(w); return there; }
    throw new Error(there.kind === 'keys' ? `This wallet is already here, as “${there.name}”. Open it from the wallet list.` : `This address is already watched here, as “${there.name}”.`);
  }
  const entry = { id: newId(), name: name || walletName(w.list, kind, vault.address), kind, address: vault.address, added: Date.now() };
  await idbSet(`vault:${entry.id}`, vault);
  w.list.push(entry); w.current = entry.id; await keep(w);
  return entry;
}
async function removeWallet(id) {
  const w = structuredClone(await shelfNow());
  if (!w.list.some(x => x.id === id)) return { removed: false };
  await idbDel(`vault:${id}`); for (const n of DATA_NAMES) await idbDel(`data:${id}:${n}`);
  w.list = w.list.filter(x => x.id !== id);
  if (w.current === id) w.current = w.list[0]?.id ?? '';
  await keep(w); return { removed: true };
}

export const host = DESKTOP ? {
  kind: 'desktop',
  hello: () => local('hello'),
  loadVault: () => local('vault'),
  saveVault: (vault, replace = false) => local('vault', 'PUT', { ...vault, replace }),
  removeVault: () => local('vault', 'DELETE'),
  data: name => local(`data/${name}`),
  saveData: (name, value) => local(`data/${name}`, 'PUT', { value }),
  // The desktop app keeps one wallet file for now: the list is that one wallet.
  multi: false,
  wallets: async () => { const v = await local('vault').catch(() => null); return { v: 1, current: v ? 'main' : '', list: v ? [{ id: 'main', name: 'This wallet', kind: kindOf(v), address: v.address }] : [] }; },
  addWallet: async vault => { if (await local('vault').catch(() => null)) throw new Error('The desktop app holds one wallet for now.'); return local('vault', 'PUT', { ...vault, replace: false }); },
  useWallet: async () => ({}),
  renameWallet: async () => { throw new Error('The desktop app holds one wallet for now.'); },
  removeWallet: () => local('vault', 'DELETE'),
  settings: () => local('settings'),
  saveSettings: s => local('settings', 'PUT', s),
  chooseNetwork: id => local('network', 'PUT', { id }),
  miner: {
    native: true,
    state: () => local('miner'),
    start: o => local('miner/start', 'POST', o),
    stop: () => local('miner/stop', 'POST'),
  },
} : {
  kind: 'web',
  hello: async () => ({ desktop: false, settings: { ...WEB_DEFAULTS, ...store.get(SETTINGS) } }),
  multi: true,
  // A wallet saved by an older copy of this page left open in another tab lands in the old place: it joins the list.
  wallets: async () => {
    const w = await shelfNow(), stray = await idbGet('vault');
    if (stray && w.list.length) { try { await addWallet(stray); await idbDel('vault'); const n = await shelfNow(); n.current = w.current; await keep(n); } catch { /* already here: the old copy stays where it is */ } }
    return structuredClone(await shelfNow());
  },
  addWallet,
  removeWallet,
  useWallet: async id => { const w = structuredClone(await shelfNow()); if (!w.list.some(x => x.id === id)) throw new Error(`That wallet isn’t ${DESKTOP ? 'on this computer' : 'in this browser'} any more.`); w.current = id; await keep(w); return { used: id }; },
  renameWallet: async (id, name) => { const w = structuredClone(await shelfNow()), e = w.list.find(x => x.id === id); if (!e) throw new Error(`That wallet isn’t ${DESKTOP ? 'on this computer' : 'in this browser'} any more.`); e.name = name; await keep(w); return e; },
  // The open wallet's locked file. Saving keeps it in the same place: a new password, or a restore of the same words.
  loadVault: async () => { const id = await cur(); return id ? idbGet(`vault:${id}`) : null; },
  saveVault: async (vault, replace = false, proof = null) => {
    const w = structuredClone(await shelfNow()), e = w.list.find(x => x.id === w.current);
    if (!e) { await addWallet(vault); return { saved: true }; }
    const old = await idbGet(`vault:${e.id}`);
    // A locked file for a different address is never written over, even when asked to replace: only the same
    // wallet (a new password, or its own words restored) or a watched address may be. Others go in as another wallet.
    if (old && old.address !== vault.address && !isWatch(old)) throw new Error(`This ${PLACE} already has a different wallet here. Add it as another wallet instead.`);
    await idbSet(`vault:${e.id}`, DESKTOP && proof ? { ...vault, proof } : vault);
    e.kind = kindOf(vault); e.address = vault.address; await keep(w);
    return { saved: true };
  },
  removeVault: async () => { const id = await cur(); if (id) await removeWallet(id); return { removed: true }; },
  data: async name => { const id = await cur(); return id && DATA_NAMES.includes(name) ? idbGet(`data:${id}:${name}`) : null; },
  saveData: async (name, value) => { const id = await cur(); if (!id || !DATA_NAMES.includes(name)) throw new Error('Not here.'); await idbSet(`data:${id}:${name}`, value); return { saved: true }; },
  settings: async () => ({ ...WEB_DEFAULTS, ...store.get(SETTINGS) }),
  saveSettings: async s => { const v = { ...WEB_DEFAULTS, ...store.get(SETTINGS), ...s }; store.set(SETTINGS, v); return v; },
  miner: null, // set below, once the node is known
};

// The website talks to its own /api. The desktop app forwards /api to the node chosen in Settings.
// The web wallet asks the node of the network picked in Settings (kept on this device), or its own site's /api
// while there is nothing to pick (core/networks.js: webApi). The desktop app always asks its own /api.
export const PICKED = 'nostra-network';
const picked = () => { try { return DESKTOP ? '' : localStorage.getItem(PICKED) ?? ''; } catch { return ''; } };
// The network the website was set to in Settings ('' for the usual one). The desktop app says its own in hello.
export const pickedNetwork = picked;
const apiBase = () => (DESKTOP ? '/api' : webApi(picked()));
export let node = createNode({ base: apiBase() });
export function useAdapter(adapter) { node = createNode({ base: apiBase(), adapter }); if (!DESKTOP) host.miner.node = node; }
if (!DESKTOP) host.miner = new WebMiner(() => node);
