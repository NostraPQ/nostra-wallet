// What every screen shares: the locked wallet file, what the node last said, and a few helpers.
import { coins } from '../../core/money.js';
import { cleanAccounts } from '../../core/accounts.js';
import { cleanBook } from '../../core/book.js';
import { DEFAULT_NETWORK, NETWORKS, startNetwork, coinWord, finalAt, hasFaucet, readNetwork, realCoins, signingNetwork } from '../../core/networks.js';
import { capped } from '../../core/node.js';
import { esc, icon } from './dom.js';
import { idbGet } from './idb.js';
import { band } from './scene.js';
import { DESKTOP, host, keepPick, node, pickedNetwork, useAdapter, useNetwork } from './host.js';

export const state = {
  hello: null, // what the desktop app or website said about itself
  settings: null,
  vault: null, // the locked wallet file; its address is readable without the password
  info: null, // { address, kind, generation } while unlocked
  status: null, // the node's latest status
  network: null, // the node's description of its network
  account: null, // the node's view of the account in use
  online: false,
  accounts: [], // [{ index, name, address }]: Account I, II… from the same words
  active: 0, // the account in use
  book: [], // the address book: [{ name, address }]
  labels: {}, // payment id → the owner's label
  seen: '', // the network an older wallet file was first used on, from before files named their network
  wrongNet: '', // why nothing is signed or sent here: the node or the wallet file is on another network ('' : all fine)
  paying: false, // a payment is being signed or sent: the network can't be switched until it is done
  payLink: null, // a payment request waiting to fill in Send
  payWait: null, // one made for the other network: it fills in once the wallet is switched there
  wallets: { current: '', list: [] }, // every wallet in this browser: [{ id, name, kind, address }]
  adding: false, // set while a wallet is being added next to the others
};

export const redraw = () => dispatchEvent(new Event('redraw'));
export const go = to => { if (location.hash === to) redraw(); else location.hash = to; };
export const isWatch = () => state.vault?.type === 'nostra-watch';
// The address in use: the chosen account while unlocked, or the wallet's own address.
export const me = () => (!isWatch() && state.info?.address) || state.vault?.address || '';
export const accountName = () => state.accounts.find(a => a.index === state.active)?.name ?? 'My wallet';
// The accounts the lists show: every one the owner hasn't hidden (the one in use always shows).
export const shownAccounts = () => state.accounts.filter(a => !a.hidden || a.index === state.active);
// What can be done to accounts (add, rename, switch, hide, show, look for old ones). app.js fills this in, so the
// rail menu and Settings use the very same steps.
export const accountActs = {};
// A removed wallet leaves no note of its addresses in this browser: what the faucet button remembered goes with it.
export function forgetFaucet(addresses, last = false) {
  try {
    for (const a of new Set(addresses)) if (a) { localStorage.removeItem(`nostra-faucet:${a}`); localStorage.removeItem(`nostra-faucet-ids:${a}`); }
    if (last) localStorage.removeItem('nostra-faucet-ids'); // the older, shared list, once no wallet is left here
  } catch { /* storage is off: nothing was kept */ }
}
export const thisWallet = () => state.wallets.list.find(w => w.id === state.wallets.current) ?? null;
// After the open wallet changed (another one opened, or it was removed): its file, accounts and labels.
export async function reopen() {
  state.wallets = await host.wallets();
  state.vault = await host.loadVault(); state.wallets.current = host.opened?.() ?? state.wallets.current; state.info = null; state.account = null; state.after = null; state.seen = ''; state.wrongNet = ''; state.payWait = null;
  await loadData();
}

// The small files kept next to the wallet: account names, the address book, labels and the network last seen.
export async function loadData() {
  const [acc, book, labels, seen] = await Promise.all(['accounts', 'book', 'labels', 'network'].map(n => host.data(n).catch(() => null)));
  const main = state.vault?.address ?? '';
  const mine = acc?.main === main;
  state.accounts = main && !isWatch() ? cleanAccounts(mine ? acc.list : [], main) : [];
  state.active = mine && state.accounts.some(a => a.index === acc.active) ? acc.active : 0;
  state.book = cleanBook(book);
  state.labels = labels && typeof labels === 'object' ? labels : {};
  state.seen = typeof seen === 'string' ? seen : '';
  asRead();
}
// Two tabs can have the same wallet open. Each save reads the file again under a lock and puts in only what this tab changed
// since it last read it, so one tab never writes over what the other saved.
let base = { book: new Map(), labels: new Map(), accounts: new Map() };
const maps = { book: () => new Map(state.book.map(c => [c.address, JSON.stringify(c)])), labels: () => new Map(Object.entries(state.labels).map(([k, v]) => [k, JSON.stringify(v)])), accounts: () => new Map(state.accounts.map(a => [String(a.index), JSON.stringify(a)])) };
const asRead = (...names) => { for (const n of names.length ? names : ['book', 'labels', 'accounts']) base[n] = maps[n](); };
const dataLock = work => (globalThis.navigator?.locks ? navigator.locks.request('nostra-wallet-data', work) : work());
function merged(name, there) {
  const mine = maps[name](), was = base[name], now = new Map(there);
  for (const k of new Set([...was.keys(), ...mine.keys()])) if (was.get(k) !== mine.get(k)) { if (mine.has(k)) now.set(k, mine.get(k)); else now.delete(k); }
  return now;
}
const values = m => [...m.values()].map(v => JSON.parse(v));
const FILES = {
  book: { read: v => cleanBook(v).map(c => [c.address, JSON.stringify(c)]), take: m => { state.book = cleanBook(values(m)); }, write: () => state.book },
  labels: { read: v => Object.entries(v && typeof v === 'object' ? v : {}).map(([k, x]) => [k, JSON.stringify(x)]), take: m => { state.labels = Object.fromEntries([...m].map(([k, v]) => [k, JSON.parse(v)])); }, write: () => state.labels },
  accounts: { read: v => (v?.main === state.vault.address ? cleanAccounts(v.list, state.vault.address) : state.accounts).map(a => [String(a.index), JSON.stringify(a)]), take: m => { state.accounts = cleanAccounts(values(m), state.vault.address); }, write: () => ({ main: state.vault.address, list: state.accounts, active: state.active }) },
};
const saveFile = name => dataLock(async () => {
  const whose = state.vault?.address;
  const there = await host.data(name).catch(() => { throw new Error('This device couldn’t read what is already saved, so nothing was written over it. Try again in a moment.'); });
  if (state.vault?.address !== whose) throw new Error('Another wallet was opened meanwhile, so this wasn’t saved.');
  // Nothing there although this tab had read something: the browser lost it, so everything this tab knows is written back.
  if (there !== null || !base[name].size) FILES[name].take(merged(name, FILES[name].read(there)));
  const written = maps[name]();
  await host.saveData(name, FILES[name].write()); base[name] = written; // a change made during the save stays one to be saved
});
export const saveAccounts = () => saveFile('accounts');
export const saveBook = () => saveFile('book');
export const saveLabels = () => saveFile('labels');
// What another tab saved meanwhile, taken in when this tab comes back in front or opens a list.
export const syncFiles = () => (state.vault ? dataLock(async () => {
  const whose = state.vault?.address, names = isWatch() ? ['book', 'labels'] : ['book', 'labels', 'accounts'], files = await Promise.all(names.map(n => host.data(n).catch(() => undefined)));
  if (state.vault?.address !== whose) return;
  names.forEach((n, i) => { if (files[i] === undefined || (files[i] === null && base[n].size > (n === 'accounts' ? 1 : 0))) return; FILES[n].take(merged(n, FILES[n].read(files[i]))); asRead(n); });
}).catch(() => {}) : Promise.resolve());
// The open wallet's file as it is kept now: another tab may have changed its password. Never another wallet's.
export async function freshVault() {
  const id = host.opened?.(), v = id ? await idbGet(`vault:${id}`).catch(() => null) : null;
  if (v && v.address === state.vault?.address && v.type === state.vault.type) state.vault = v;
  return state.vault;
}
// What the wallet makes of the node's network: { network, problem, text } (core/networks.js).
// A node on another network than the one this wallet is set to is a problem too: the person's choice counts, not the node's.
export const network = () => readNetwork(state.status, ownNetwork().id);
// The network to sign for: the one this wallet is set to, with this wallet's name and first block for it. Throws, with
// words for the person, when the node is on another network. The node never chooses what is signed.
export const net = () => signingNetwork(state.vault, state.status, state.seen, state.info?.kind, ownNetwork().id);
// The network this copy was started on, before any node has answered: the desktop app's own (--network, or the one
// chosen in Settings), the website's pick, else the one it starts on (the mainnet once open). Only an open network counts.
export const ownNetwork = () => {
  const n = NETWORKS[pickedNetwork() || state.hello?.network || startNetwork()];
  return n?.genesis && !n.hidden ? n : NETWORKS[DEFAULT_NETWORK];
};
// The network a wallet is made or opened on: the one the node is on, or this wallet's own while there is no answer.
export function homeNetwork() {
  const read = network();
  if (read.problem === 'none') return ownNetwork().name;
  if (read.problem) throw new Error(`${read.text} A wallet can’t be made or opened on it.`);
  return read.network.name;
}
export const faucetHere = () => hasFaucet(here(), node.features);
// The block explorer's page for `path` on this network, or '' when the network has none.
export const explorerAt = path => { const at = network().network?.explorer; return at ? `${at}/${path}` : ''; };
// Amounts show the number and the Nostra mark as the coin sign. The coin's unit is N, and the mark is read out as "N". On a test network a small tag says so.
export const NM = '<svg class="nm" viewBox="0 0 700 700" role="img" aria-label="N"><path fill="currentColor" d="M0 0H300V300H500V600H600V0H700V700H400V400H200V100H100V700H0Z"/></svg>';
// The network the page speaks about: the node's, when it is one this wallet works with; until then this wallet's own.
export const here = () => { const read = network(); return read.network && !read.problem ? read.network : ownNetwork(); };

// The network switch, Mainnet | Testnet: on the start screen and in Settings, the same on the web and the desktop.
// A network that isn't open yet stays in view, greyed out, with when it opens. A desktop app started on the rehearsal
// shows it too. The web wallet switches at once, with the same wallet open; so does the desktop app since 1.0.1
// (`live` in its hello). An older desktop app opens on the chosen network the next time it starts.
export function netSwitch(id) {
  const now = DESKTOP ? pickedNetwork() || state.hello?.network : here().id;
  const ids = ['mainnet', 'testnet', ...(DESKTOP && now === 'rehearsal' ? ['rehearsal'] : [])];
  const open = n => Boolean(n.genesis && !n.hidden) && (DESKTOP ? (state.hello?.networks ?? []).some(x => x.id === n.id) : Boolean(n.web));
  return `<div class="seg netswitch" id="${id}" role="group" aria-label="Network">${ids.map(i => NETWORKS[i]).map(n => open(n) || n.id === now
    ? `<button type="button" data-n="${n.id}" aria-pressed="${n.id === now}">${esc(n.label)}</button>`
    : `<button type="button" data-n="${n.id}" aria-pressed="false" disabled>${esc(n.label)}<small>opens next week</small></button>`).join('')}</div>`;
}
export async function pickNetwork(id) {
  if (DESKTOP && !state.hello?.live) {
    await host.chooseNetwork(id);
    return `Saved. Close the wallet and open it again: it opens on the ${(NETWORKS[id]?.label ?? id).toLowerCase()}.`;
  }
  if (id === ownNetwork().id) return '';
  if (state.paying) throw new Error('A payment is being signed or sent. Switch when it is done.');
  if (host.miner) await host.miner.stop().catch(() => {});
  if (state.paying) throw new Error('A payment is being signed or sent. Switch when it is done.');
  // The desktop app keeps a node address per network: that network's settings first. Without them, no switch.
  const settings = DESKTOP ? await host.settings(id) : null;
  if (DESKTOP) await host.chooseNetwork(id); // the app opens on it next time, and starts its own node there if Settings says so
  else try { keepPick(id); } catch { /* this browser keeps nothing: the switch holds for this visit */ }
  // Same wallet, same address, same password. Everything the other network's node said is forgotten.
  useNetwork(id);
  if (settings) { state.settings = settings; if (settings.adapter) useAdapter(settings.adapter); }
  Object.assign(state, { status: null, network: null, account: null, accountFor: '', miner: null, online: null, wrongNet: '' });
  asking = null;
  dispatchEvent(new Event('networkchange'));
  return '';
}
// Wires a switch made by netSwitch: a press on another open network picks it.
export function onNetSwitch(box, toast) {
  box?.addEventListener('click', async e => {
    const b = e.target.closest('[data-n]'); if (!b || b.disabled || b.getAttribute('aria-pressed') === 'true') return;
    try {
      const said = await pickNetwork(b.dataset.n);
      if (said) { for (const x of box.querySelectorAll('[data-n]')) x.setAttribute('aria-pressed', String(x === b)); toast(said, 'good'); }
    } catch (err) { toast(err.message, 'bad'); }
  });
}
// Real N only on mainnet. Everywhere else amounts carry a small tag with the network's name, so no test coin reads as real.
export const onTest = () => !realCoins(here());
export const testTag = () => onTest() ? `<span class="tag nt">${esc(here().label)}</span>` : '';
// The network's name beside every screen's title: the same address has a balance of its own on each network
//. The app shell keeps it current when the node's answer arrives (app.js: netState).
export const netChip = () => `<span class="tag pnet${onTest() ? '' : ' real'}" title="${onTest() ? `${esc(here().title)}. Its N has no value.` : 'The Nostra mainnet. N here is real.'}">${esc(here().label)}</span>`;
// The network's name beside the balance: the test tag, or "Mainnet" where N is real.
export const netTag = () => testTag() || '<span class="tag mn">Mainnet</span>';
// "N" on mainnet, "testnet N" or "rehearsal N" where the coins have no value.
export const coinName = () => coinWord(here());
// Confirmations for a final payment here (7 on the testnet, 100 on mainnet and its rehearsal).
// Never fewer than the node itself asks for (its `settled.usual`), so a node that waits longer is followed.
export const finalHere = () => { const n = Number(state.network?.settled?.usual); return Math.max(finalAt(here()), Number.isInteger(n) && n > 0 && n <= 1000 ? n : 0); };
// Whether this network has a season with node rewards (the testnet's Season 1). Never on mainnet.
export const seasonHere = () => Boolean(here().season);
export const amount = (units, digits = 8) => `<span class="amt notranslate" translate="no">${coins(units, digits)}${NM}</span>`;
export { host, node };

// One question per address at a time: a screen opening while the same answer is on its way waits for that one.
// state.accountFor says whose answer state.account is, so a screen can show it at once and refresh after.
let asking = null;
// Coins the bridge pays in from the reserve arrive by the chain's own rule, with no payment, so the node's list never
// shows them; only the balance rises. The bridge keeps the record of every lock it paid (bridge-api/credits, on the
// explorer's host, which the web wallet already asks). Mainnet only. A row that doesn't read right is left out, and if
// the record can't be read in time, History shows the payments alone.
const HEX = /^[0-9a-f]{64}$/, TX = /^0x[0-9a-f]{64}$/i, HOLDER = /^0x[0-9a-f]{40}$/i, UNITS = /^\d{1,30}$/;
const whole = v => Number.isSafeInteger(v) && v >= 0;
const creditOk = (c, who) => c && typeof c === 'object' && String(c.to).toLowerCase() === who.toLowerCase() && whole(c.lock) && UNITS.test(String(c.nUnits))
  && whole(c.paidAtBlock) && whole(c.paidAtTime) && (c.paidBy === 'reserve' || (c.paidBy === 'payer' && HEX.test(String(c.paymentId))))
  && (c.robinhoodTx == null || TX.test(String(c.robinhoodTx))) && (c.holder == null || HOLDER.test(String(c.holder)));
// The account never waits long for it: after the node's answer, at most 1.5 s more. A late or failed answer leaves the
// last good one for this address in place, and a late one is kept for the next refresh.
let creditsSeen = { who: '', list: [] };
const creditsKnown = who => (creditsSeen.who === who ? creditsSeen.list : []);
function bridgeCredits(who) {
  const at = here().id === 'mainnet' ? here().explorer : '';
  if (!at || typeof fetch !== 'function') return Promise.resolve([]);
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
  return fetch(`${at}/bridge-api/credits/${encodeURIComponent(who)}`, { cache: 'no-store', credentials: 'omit', signal: stop.signal })
    .then(async r => (r.ok ? JSON.parse(await capped(r)) : null))
    .then(j => {
      if (!Array.isArray(j?.credits)) return creditsKnown(who);
      const list = j.credits.filter(c => creditOk(c, who)).map(c => ({ lock: c.lock, nUnits: String(c.nUnits), paidBy: c.paidBy, paidAtBlock: c.paidAtBlock, paidAtTime: c.paidAtTime, paymentId: c.paidBy === 'payer' ? c.paymentId : null, holder: c.holder ?? null, robinhoodTx: c.robinhoodTx ?? null, lockMatches: c.lockMatches !== false }));
      creditsSeen = { who, list };
      return list;
    })
    .catch(() => creditsKnown(who))
    .finally(() => clearTimeout(t));
}
const creditsSoon = (who, asked) => Promise.race([asked, new Promise(ok => setTimeout(() => ok(creditsKnown(who)), 1500))]);
export async function loadAccount() {
  const who = me(), at = node; if (!who) return null;
  if (asking?.who === who && asking.at === at) return asking.p;
  // The node lists an address's waiting payments only when it sent them. Payments coming in (like a faucet gift) are
  // found in the node's list of waiting payments and shown too, marked as waiting, until a block takes them.
  const coming = node.waiting ? node.waiting().catch(() => []) : Promise.resolve([]);
  const asked = bridgeCredits(who);
  const p = Promise.all([node.account(who), coming]).then(async ([a, w]) => {
    const credits = await creditsSoon(who, asked);
    if (at !== node) return new Promise(() => {}); // the network was switched meanwhile: this answer is the other one's, and is dropped
    const known = new Set((a.payments ?? []).map(x => x.id));
    const extra = (Array.isArray(w) ? w : []).filter(x => x?.to === who && x.from !== who && x.kind !== 'keyChange' && !known.has(x.id)).map(x => ({ ...x, height: null, coming: true }));
    if (extra.length) a = { ...a, payments: [...extra, ...(a.payments ?? [])] };
    a = { ...a, credits };
    if (me() === who) { state.account = a; state.accountFor = who; }
    return a;
  })
    .finally(() => { if (asking?.p === p) asking = null; });
  asking = { who, at, p };
  return p;
}
// The last answer for the address in use, if there is one (shown while a fresh one is asked for).
export const cachedAccount = () => (state.account && state.accountFor === me() ? state.account : null);

// The opening of each screen: Latin title, plain English, a line, and engraved art.
export function hero({ la, en, lead = '', art = '', alt = '', extra = '' }) {
  return `<header class="hero rise"><div><h1>${la}</h1><p class="en">${en}</p>${lead ? `<p class="lead">${lead}</p>` : ''}${extra}</div>${art ? `<img class="art" src="ui/art/${art}.webp" alt="${esc(alt)}" decoding="async">` : ''}</header>`;
}

// The top of each screen inside the app: an English title, its Latin name, one line, and buttons.
export function page({ title, la = '', sub = '', acts = '', back = '', art = '', alt = '', hero = '' }) {
  if (art) return band({ art, alt, title: `${title}${netChip()}`, la, sub, acts, back, hero });
  return `${back ? `<a class="back" href="${esc(String(back[0]).startsWith('#/') ? back[0] : '#/overview')}">${icon('back')} ${esc(back[1])}</a>` : ''}<header class="ph"><div><h1>${title}${netChip()}${la ? `<span class="la">${la}</span>` : ''}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</header>`;
}

// An empty state: a small engraved picture, a line, and what to do next.
// An empty list: the kit's state card, with a calm line icon and no colour.
const EMPTY_ICON = '<span class="k-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 13l2.5-7h11L20 13v5H4zM4 13h5l1 2h4l1-2h5"/></svg></span>';
export const emptyState = ({ title, text = '', action = '' }) => `<div class="k-state empty">${EMPTY_ICON}<div>${title ? `<b>${title}</b>` : ''}${text ? `<p>${text}</p>` : ''}${action ? `<div class="k-act">${action}</div>` : ''}</div></div>`;

// Tabs inside a screen. items: [[key, label]]; each links to #/<screen>/<key>.
export const tabs = (screen, items, current) => `<nav class="tabs" role="tablist">${items.map(([k, label]) => `<a role="tab" href="#/${screen}/${k}" aria-selected="${k === current}">${label}</a>`).join('')}</nav>`;

// A request that failed: a plain line where the answer would have been, and a button that really asks again.
// `again` may take a while; the button waits for it, so two tries never run at once.
export function tryAgain(el, { title = '', text, again, label = 'Try again' }) {
  if (!el) return;
  el.innerHTML = `<div class="note bad retry" role="alert"><div>${title ? `<b>${esc(title)}</b>` : ''}${esc(text)}</div><button class="btn sm" type="button" data-again>${esc(label)}</button></div>`;
  const b = el.querySelector('[data-again]');
  b.onclick = async () => { b.disabled = true; b.textContent = 'Trying…'; try { await again(); } catch { /* the caller shows what went wrong */ } finally { if (b.isConnected) { b.disabled = false; b.textContent = label; } } };
}
export const loading = (text = 'Loading…') => `<p class="loading"><span class="spin"></span> ${text}</p>`;
// The network's short name for the page. A network this version doesn't work with is not named.
export const netName = () => { const read = network(); return read.problem === 'none' ? '' : read.problem === 'other' ? 'Another network' : read.network && !read.network.hidden ? read.network.label : 'Another network'; };

export const needs = (text = 'Needs chain support') => `<span class="tag need">${text}</span>`;
export const dirIcon = out => `<span class="dir ${out ? 'out' : 'in'}">${icon(out ? 'out' : 'in')}</span>`;
