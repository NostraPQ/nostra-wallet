// Where the wallet runs. The desktop app keeps the locked wallet file on disk and mines in native threads.
// The website keeps it in this browser and mines in web workers. The screens use the same calls for both.
import { createNode } from '../../core/node.js';
import { pickFor, readNetwork, startNetwork, webApi, webChoices } from '../../core/networks.js';
import { WebMiner } from './web-miner.js';
import { idbDel, idbGet, idbKeys, idbSet, localToken } from './idb.js';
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
export const DATA_NAMES = ['book', 'labels', 'accounts', 'network', 'sent'];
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
// Which wallet this page has open. The list's `current` is shared by every tab (it is the one a new tab starts with), so
// another tab can change it at any moment. What this page saves or removes is always the wallet it has open itself.
//   OPEN  the wallet whose file this page holds     NEXT  the one picked to be opened next (useWallet, then loadVault)
let OPEN = '', NEXT = '';
const mine = async () => OPEN || (await shelfNow()).current;
// The list is read, changed and written back. Two tabs doing that at the same moment could lose one's change, so they take
// turns. A tab that was put to sleep in the middle isn't waited for longer than three seconds.
async function inTurn(work) {
  const locks = globalThis.navigator?.locks; let began = false;
  if (!locks) return work();
  try { return await locks.request('nostra-wallet-list', { signal: AbortSignal.timeout(3000) }, () => { began = true; return work(); }); }
  catch (e) { if (began) throw e; return work(); }
}
const openNew = async (vault, name = '') => { const e = await putWallet(vault, name); OPEN = e.id; NEXT = ''; return e; }; // a wallet just added is the one this page opens
const addWallet = (vault, name = '') => inTurn(() => openNew(vault, name));
// `kind`: what the person was shown, 'keys' or 'watch'. An address that was only watched may have become a full wallet in
// another tab since: that one isn't removed as if nothing could be lost.
const CHANGED = 'This wallet was changed in another tab. Nothing was removed. Reload the page and try again.';
const removeWallet = (id, kind) => inTurn(async () => {
  const file = await idbGet(`vault:${id}`);
  if (file && kindOf(file) !== kind) throw new Error(CHANGED);
  return dropWallet(id);
});
// A file that is kept here but fell off the list (two tabs of an older version changing it at once) goes back on it.
async function findLost() {
  if (DESKTOP) return;
  const w = structuredClone(await shelfNow()), before = w.list.length;
  for (const key of await idbKeys()) {
    const id = /^vault:(.+)$/.exec(key)?.[1]; if (!id || w.list.some(x => x.id === id)) continue;
    const v = await idbGet(key); if (!v?.address || !['nostra-wallet', 'nostra-watch'].includes(v.type)) continue;
    const there = w.list.find(x => x.address === v.address);
    if (there) { // its address is only watched here: the full wallet takes that place
      if (there.kind === 'watch' && kindOf(v) === 'keys') { await idbSet(`vault:${there.id}`, v); there.kind = 'keys'; await keep(w); await idbDel(key); }
      continue;
    }
    w.list.push({ id, name: walletName(w.list, kindOf(v), v.address), kind: kindOf(v), address: v.address, added: v.made ?? Date.now() });
  }
  if (w.list.length !== before) { if (!w.list.some(x => x.id === w.current)) w.current = w.list[0].id; await keep(w); }
}
async function putWallet(vault, name = '') {
  const w = structuredClone(await shelfNow()), kind = kindOf(vault), there = w.list.find(x => x.address === vault.address);
  // on the list, but its file is gone: the file goes back in its place
  if (there && !(await idbGet(`vault:${there.id}`))) { await idbSet(`vault:${there.id}`, vault); there.kind = kind; w.current = there.id; await keep(w); return there; }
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
async function dropWallet(id) {
  const w = structuredClone(await shelfNow());
  if (!w.list.some(x => x.id === id)) return { removed: false };
  const { address, kind } = w.list.find(x => x.id === id), second = [];
  // A second file of the same wallet, left by an older version, goes too: otherwise it would come back by itself. But one
  // with keys never goes along with an address that is only watched. This is looked at before anything is deleted.
  if (!DESKTOP) for (const key of await idbKeys()) {
    if (!/^vault(:|$)/.test(key) || w.list.some(x => key === `vault:${x.id}`)) continue;
    const v = await idbGet(key); if (v?.address !== address) continue;
    if (kind === 'watch' && kindOf(v) !== 'watch') throw new Error(CHANGED);
    second.push(key);
  }
  await idbDel(`vault:${id}`); for (const n of DATA_NAMES) await idbDel(`data:${id}:${n}`);
  for (const key of second) await idbDel(key);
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
  wallets: () => inTurn(async () => {
    await findLost();
    const w = await shelfNow(), stray = await idbGet('vault');
    if (stray && w.list.length) { try { await putWallet(stray); await idbDel('vault'); const n = await shelfNow(); n.current = w.current; await keep(n); } catch { /* already here: the old copy stays where it is */ } }
    const all = structuredClone(await shelfNow()), id = NEXT || OPEN;
    // this page's own, whatever another tab opened since; none when another tab removed it
    if (id) all.current = all.list.some(x => x.id === id) ? id : '';
    return all;
  }),
  addWallet,
  removeWallet,
  useWallet: id => inTurn(async () => { const w = structuredClone(await shelfNow()); if (!w.list.some(x => x.id === id)) throw new Error(`That wallet isn’t ${DESKTOP ? 'on this computer' : 'in this browser'} any more.`); w.current = id; await keep(w); NEXT = id; return { used: id }; }),
  renameWallet: (id, name) => inTurn(async () => { const w = structuredClone(await shelfNow()), e = w.list.find(x => x.id === id); if (!e) throw new Error(`That wallet isn’t ${DESKTOP ? 'on this computer' : 'in this browser'} any more.`); e.name = name; await keep(w); return e; }),
  // The open wallet's locked file. Saving keeps it in the same place: a new password, or a restore of the same words.
  loadVault: async () => {
    const w = await shelfNow(), ids = [...new Set([NEXT, OPEN, w.current, ...w.list.map(x => x.id)])].filter(x => x && w.list.some(y => y.id === x));
    for (const id of ids) { const v = await idbGet(`vault:${id}`); if (v) { OPEN = id; NEXT = ''; return v; } } // one whose file is gone is passed over
    OPEN = NEXT = ''; return null;
  },
  // The wallet this page really opened. The page names it by this, never by the one that was asked for.
  opened: () => OPEN,
  // `was`: the file this one was made from. If the one kept here is another by now (a password changed in another tab), nothing is written.
  saveVault: (vault, replace = false, proof = null, was = null) => inTurn(async () => {
    const id = await mine(), w = structuredClone(await shelfNow()), e = w.list.find(x => x.id === id);
    if (!e && OPEN && !replace) throw new Error('This wallet was removed in another tab. Nothing was changed.');
    if (!e) { await openNew(vault); return { saved: true }; }
    const old = await idbGet(`vault:${e.id}`);
    // A file for a different address is never written over, even when asked to replace: only the same wallet may be (a
    // new password, or its own words restored). Others go in as another wallet.
    if (old && old.address !== vault.address) throw new Error(`This ${PLACE} already has a different wallet here. Add it as another wallet instead.`);
    if (was && old && !same(old, was)) throw new Error('This wallet’s password was changed in another tab just now. Nothing was changed here. Try again with the newest password.');
    // Written, then read back: if this browser didn't keep it exactly, the file from before goes back in its place.
    const next = DESKTOP && proof ? { ...vault, proof } : vault;
    const key = `vault:${e.id}`, there = () => idbGet(key).catch(() => null);
    try {
      await idbSet(key, next);
      if (!DESKTOP && !same(await idbGet(key), next)) throw new Error(`This ${PLACE} didn’t keep the new file.`);
    } catch (err) {
      if (DESKTOP || !old) throw err; // the app writes a file whole or not at all
      if (!same(await there(), old)) await idbSet(key, old).catch(() => {});
      if (same(await there(), old)) throw new Error(`${err.message} Your wallet is as it was, with its old password.`);
      throw new Error(`${err.message} The file from before couldn’t be put back either. Keep this page open and save a copy now: Security, then Wallet file. Your 24 words always bring the wallet back.`);
    }
    if (e.kind !== kindOf(vault)) { e.kind = kindOf(vault); await keep(w); }
    return { saved: true };
  }),
  // `shown`: the wallet on screen. If the file here is another's, or of another kind, nothing is removed.
  removeVault: shown => inTurn(async () => {
    const id = OPEN, file = id ? await idbGet(`vault:${id}`) : null;
    if (file && file.address !== shown?.address) throw new Error('The wallet on screen isn’t the one kept here. Nothing was removed. Reload the page and try again.');
    if (file && kindOf(file) !== kindOf(shown)) throw new Error(CHANGED);
    if (id) await dropWallet(id);
    OPEN = ''; return { removed: true };
  }),
  data: async name => { const id = await mine(); return id && DATA_NAMES.includes(name) ? idbGet(`data:${id}:${name}`) : null; },
  saveData: async (name, value) => { const id = await mine(); if (!DATA_NAMES.includes(name)) throw new Error('Not here.'); if (!(await shelfNow()).list.some(x => x.id === id)) throw new Error('This wallet was removed in another tab.'); await idbSet(`data:${id}:${name}`, value); return { saved: true }; },
  settings: async () => ({ ...WEB_DEFAULTS, ...store.get(SETTINGS) }),
  saveSettings: async s => { const v = { ...WEB_DEFAULTS, ...store.get(SETTINGS), ...s }; store.set(SETTINGS, v); return v; },
  miner: null, // set below, once the node is known
};

// The website talks to its own /api. The desktop app forwards /api to the node chosen in Settings.
// The web wallet asks the node of the network picked in Settings (kept on this device), or its own site's /api
// while there is nothing to pick (core/networks.js: webApi). The desktop app asks its own /api for the network it
// started on, and /net/<id>/api once the switch picked another (desktop 1.0.1: one list, the switch at once).
const PICKED = 'nostra-network', PICKED_DAY = 'nostra-network-day';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
// Read as the page starts; after that only the switch changes it, so a page left open past midnight keeps its network.
let PICK = (() => { try { return DESKTOP ? '' : pickFor(localStorage.getItem(PICKED), localStorage.getItem(PICKED_DAY), today()); } catch { return ''; } })();
const picked = () => PICK;
// Keeps the choice for the next start of the page. The testnet is kept for today only (core/networks.js: pickFor).
export function keepPick(id) {
  try { localStorage.setItem(PICKED_DAY, today()); localStorage.setItem(PICKED, id); } catch { throw new Error('This browser can’t keep the choice.'); }
}
// The network the website was set to in Settings ('' for the usual one). The desktop app says its start network in
// hello; this is '' there until the switch picks one.
export const pickedNetwork = picked;
const apiBase = () => (DESKTOP ? (PICK ? `/net/${PICK}/api` : '/api') : webApi(picked()));
// Answers belong to the network they were asked on. After a switch, an answer still on its way from the network left
// behind is dropped: whoever waited for it belongs to a screen that is gone, so a testnet number can't land on a
// mainnet screen, or the other way round.
let era = 0;
const never = new Promise(() => {});
// And they count only from a node that is on that network. Its own status says which one it is on: until that is the
// network picked here, nothing it says about balances, payments or blocks is shown, and nothing is sent to it. (The
// desktop app reads the node's network against its own in state.js, and here too once the switch was used.)
function rightOnly(n, want) {
  const out = { ...n };
  let read = null, asking = null;
  const status = () => Promise.resolve(n.status()).then(s => { read = readNetwork(s, want); return s; });
  const right = async () => {
    if (!read) await (asking ??= status().finally(() => { asking = null; }));
    if (read.problem) throw new Error(`${read.text || 'The node didn’t say which network it is on.'} Nothing it says is shown, and nothing is sent to it.`);
  };
  const answer = (k, f, a) => (k === 'status' ? status() : k === 'network' || !want ? f(...a)
    : k === 'account' ? Promise.resolve(f(...a)).then(async v => { await status(); await right(); return v; }) // a balance: the node is asked again after its answer
    : k === 'submit' || k === 'faucet' || k === 'changeKeys' || k === 'submitWork' ? right().then(() => f(...a)) // sent only once the node is known
      : Promise.all([f(...a), right()]).then(([v]) => v));
  for (const [k, f] of Object.entries(n)) if (typeof f === 'function') out[k] = async (...a) => answer(k, f, a);
  return out;
}
function ofThisEra(n, want = DESKTOP ? PICK : PICK || startNetwork()) {
  const born = era, g = rightOnly(n, want), out = { ...g };
  for (const [k, f] of Object.entries(g)) if (typeof f === 'function') out[k] = (...a) => f(...a).then(v => (born === era ? v : never), e => { if (born === era) throw e; return never; });
  return out;
}
// A node of every network the website can be switched to, for questions about all of them at once. Not tied to the switch.
export const everyNode = () => (DESKTOP ? [{ label: '', node }] : webChoices().map(x => ({ label: x.label.toLowerCase(), node: rightOnly(createNode({ base: x.web, adapter: kindOfNode, web: true }), x.id) })));
let kindOfNode;
export let node = ofThisEra(createNode({ base: apiBase(), web: !DESKTOP }));
export function useAdapter(adapter) { kindOfNode = adapter; node = ofThisEra(createNode({ base: apiBase(), adapter, web: !DESKTOP })); if (!DESKTOP) host.miner.node = node; }
// The website's switch between networks: from here on every question goes to that network's node.
export function useNetwork(id) { PICK = id; era++; useAdapter(kindOfNode); }
if (!DESKTOP) host.miner = new WebMiner(() => node);
