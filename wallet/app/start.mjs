// The Nostra desktop wallet. Run: node wallet/app/start.mjs
// It needs only Node.js 22 or newer, which also runs the miner. It serves the wallet on this computer only
// (127.0.0.1), opens it in its own window, keeps the locked wallet files on disk, and runs the miner in threads.
// The screens (ui/, core/, vendor/) are the website wallet's, copied in by make-desktop.mjs. Don't edit them here.
//
// Options:
//   --node http://127.0.0.1:4310   the node to use (also changeable in Settings)
//   --port 4198                    where the wallet is served on this computer
//   --data <folder>                where the wallet files and settings are kept (default: the system's app-data folder)
//   --network testnet              testnet, mainnet or rehearsal (default: the one chosen last, else the mainnet once open)
//   --web                          website mode: no wallet file on disk and no desktop miner, like wallet.nostra.sh
//   --no-open                      don't open a window
import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { homedir, platform } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createNode, ADAPTERS, DEFAULT_ADAPTER } from './core/node.js';
import { DEFAULT_NETWORK, NETWORKS, startNetwork } from './core/networks.js';
import { Miner } from './miner/engine.mjs';

const APP = import.meta.dirname;
const PROJECT = path.resolve(APP, '..', '..');
// The node's code and the signature code sit next to the app in a download, and two folders up in the project.
const beside = name => [path.join(APP, name), path.join(PROJECT, name)].find(dir => existsSync(dir)) ?? path.join(PROJECT, name);
const CLAVIS = beside('clavis');
const VERSION = '1.0.0';

const { values: options } = parseArgs({
  options: {
    node: { type: 'string' },
    port: { type: 'string', default: '4198' },
    data: { type: 'string' },
    network: { type: 'string' },
    web: { type: 'boolean', default: false },
    'no-open': { type: 'boolean', default: false },
    app: { type: 'boolean', default: false }, // started by the double-click launchers: quits when its window is closed
  },
});

const DESKTOP = !options.web;
const PORT = Number(options.port);
const log = message => console.log(`${new Date().toTimeString().slice(0, 8)}  ${message}`);

function appData() {
  if (options.data) return path.resolve(options.data);
  const home = homedir();
  if (platform() === 'darwin') return path.join(home, 'Library', 'Application Support', 'Nostra Wallet');
  if (platform() === 'win32') return path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'Nostra Wallet');
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, '.config'), 'nostra-wallet');
}
const ROOT = appData();
// The network this run is for, from the wallet's one list of networks (core/networks.js): its public node, the
// ports of a node on this computer, and the name of the folder that node keeps its blocks in. Chosen with --network,
// else the network chosen last (CHOSEN, a plain name, no keys), else the testnet.
const CHOSEN = path.join(ROOT, 'network.txt');
const chosen = options.network ?? ((await readFile(CHOSEN, 'utf8').catch(() => '')).trim() || startNetwork());
const NET = NETWORKS[chosen];
if (!NET || NET.kind === 'practice') { console.error(`There is no network called “${chosen}”. Use testnet, mainnet or rehearsal.`); process.exit(1); }
// A network with no first block in the list isn't open yet: the app doesn't start on it, so nothing can be signed for it.
if (!NET.genesis || NET.hidden) { console.error(`The ${NET.label.toLowerCase()} isn’t open yet. This wallet can join it once it starts. Use --network testnet until then.`); process.exit(1); }
// Each network keeps its own wallets, settings and node: the testnet in the app folder itself (where they always
// were), any other network in a folder of its own inside it (mainnet/, rehearsal/).
const DATA = NET.id === DEFAULT_NETWORK ? ROOT : path.join(ROOT, NET.id);
// The networks the app offers: those with a first block in the list (the mainnet once it starts). The rehearsal is
// only for runs started with --network rehearsal: it is offered while the app runs on it, never otherwise.
const OPEN = Object.values(NETWORKS).filter(n => n.genesis && !n.hidden && n.kind !== 'practice' && n.id !== 'local' && (n.id !== 'rehearsal' || NET.id === 'rehearsal'));
const FILES = { vault: path.join(DATA, 'wallet.json'), settings: path.join(DATA, 'settings.json') };
// The node and signature code. The testnet keeps the chain code it runs on today; the mainnet and the rehearsal use
// the mainnet release's folder. pack.sh reads this one line to put that folder in every download: at the freeze
// it is the only line to change.
const MAINNET_CHAIN = 'chain-1.0.0';
const CHAIN = NET.id === DEFAULT_NETWORK ? beside('chain') : beside(MAINNET_CHAIN);
// The wallet uses that network's public node unless another is chosen. A node on this computer is a choice in Settings.
const LOCAL_NODE = `http://127.0.0.1:${NET.api}`;
const DEFAULTS = { node: NET.node || `http://127.0.0.1:${NET.api}`, adapter: DEFAULT_ADAPTER, autoLock: 10, threads: 0, mineWhen: 'always' };
const DATA_NAMES = ['book', 'labels', 'accounts', 'network', 'sent']; // small files next to the wallet: no keys in them ('sent': signed payments, core/trust.js)
let settings = { ...DEFAULTS };

async function loadSettings() {
  if (DESKTOP) {
    try {
      const saved = JSON.parse(await readFile(FILES.settings, 'utf8'));
      if (saved.v !== 2 && saved.node === LOCAL_NODE) delete saved.node; // the old default was a node on this computer, which was often behind or not running
      settings = { ...DEFAULTS, ...saved };
    } catch { /* first run */ }
  }
  if (options.node) {
    try { settings = cleanSettings({ ...settings, node: options.node }); } catch (error) { console.error(`--node: ${error.message}`); process.exit(1); }
    return;
  }
  try { settings = cleanSettings(settings); } catch (error) {
    // A saved node this version won't use (for example plain http to another computer): back to the default node.
    log(`The saved node isn’t used: ${error.message} Using ${DEFAULTS.node}.`);
    settings = cleanSettings({ ...settings, node: DEFAULTS.node });
  }
}

function cleanSettings(input) {
  const out = { ...settings, ...input };
  let url;
  try { url = new URL(out.node); } catch { throw new Problem(400, 'The node address must look like http://127.0.0.1:4310.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Problem(400, 'The node address must start with http:// or https://.');
  // Plain http only reaches a node on this computer. Anywhere else, payments and answers would travel unencrypted,
  // and anyone on the way could change what the wallet is told.
  if (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Problem(400, 'Use https:// for a node on another computer. Plain http:// is only for a node on this one (127.0.0.1 or localhost).');
  out.node = url.origin + url.pathname.replace(/\/api\/?$/, '').replace(/\/+$/, '');
  if (!ADAPTERS[out.adapter]) out.adapter = DEFAULT_ADAPTER;
  out.autoLock = [1, 5, 10, 15, 30, 60].includes(Number(out.autoLock)) ? Number(out.autoLock) : 10;
  out.threads = Math.max(0, Math.min(256, Number(out.threads) || 0));
  out.mineWhen = ['always', 'idle', 'charging', 'either'].includes(out.mineWhen) ? out.mineWhen : 'always';
  return { v: 2, node: out.node, adapter: out.adapter, autoLock: out.autoLock, threads: out.threads, mineWhen: out.mineWhen };
}

// Files are written to a temporary name first, so a crash never leaves half a wallet file.
async function writeSafely(file, text) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temp, text, { mode: 0o600 });
  await rename(temp, file);
}

const nodeFor = () => createNode({ base: `${settings.node}/api`, adapter: settings.adapter });
const miner = new Miner({ node: nodeFor(), log });

class Problem extends Error { constructor(code, message) { super(message); this.code = code; } }

// The token the wallet's own window sends with every /local/ call. It is never put in the page (anyone on this
// computer, another user too, can load the page). The window gets it once, by swapping a one-time sign-in code
// from its address (POST /local/session). Codes are made only by this app for the window it opens, or for a program
// that can read the launch key file, which only this computer user can (LAUNCH_FILE, mode 600).
let TOKEN = randomBytes(24).toString('hex');
const same = (given, want) => {
  const a = Buffer.from(String(given ?? '')), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
};
const sameToken = given => same(given, TOKEN);
const LAUNCH_KEY = randomBytes(24).toString('hex'), LAUNCH_FILE = path.join(DATA, '.launch-key');
const codes = new Map(), usedCodes = new Set(), CODE_LIFE = 10 * 60_000;
function newCode() {
  const code = randomBytes(16).toString('hex');
  codes.set(code, Date.now() + CODE_LIFE);
  return code;
}
// A code works once. If a used code comes again, another program on this computer may have read the window's
// address and signed in first: every window is signed out (a new token), and the wallet must be opened again.
function swapCode(code) {
  code = String(code ?? '');
  const until = codes.get(code);
  if (until && until > Date.now()) { codes.delete(code); usedCodes.add(code); return TOKEN; }
  if (usedCodes.has(code)) { TOKEN = randomBytes(24).toString('hex'); log('A sign-in code was used twice. Every window was signed out: open the wallet again from its icon.'); }
  return '';
}

const TYPES = { '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
// What may be served, and from where. Nothing else on disk is reachable.
const ROOTS = [
  ['/ui/', path.join(APP, 'ui'), null],
  ['/core/', path.join(APP, 'core'), ['.js']],
  ['/vendor/', path.join(APP, 'vendor'), ['.js']],
  ['/chain/', CHAIN, ['.js']],
  ['/clavis/vendor/', path.join(CLAVIS, 'vendor'), ['.js']],
];
// Nothing from outside: no outside scripts, fonts, styles or connections. Inline <style> and <script> are refused;
// only style="" attributes are allowed (the screens use them for sizes). The page's import map is allowed by its hash.
// The page's first-paint loader is one inline <style> and one inline theme <script>; both are allowed by their hashes.
const csp = ({ scripts = [], styles = [] } = {}) => `default-src 'self'; img-src 'self' data: blob:; style-src 'self'${styles.map(h => ` '${h}'`).join('')}; style-src-attr 'unsafe-inline'; font-src 'self'; script-src 'self'${scripts.map(h => ` '${h}'`).join('')}; worker-src 'self'; connect-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`;
const CSP = csp();
const b64 = body => `sha256-${createHash('sha256').update(body).digest('base64')}`;
const inline = html => ({ scripts: [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => b64(m[1])), styles: [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => b64(m[1])) });
// Served from the top so the offline helper (service worker) covers the whole page. Website mode only.
const TOP_FILES = { '/sw.js': path.join(APP, 'ui', 'sw.js'), '/manifest.webmanifest': path.join(APP, 'ui', 'manifest.webmanifest') };
const HEADERS = { 'cache-control': 'no-store', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin' };

async function readJson(request, most = 256 * 1024) {
  let size = 0; const parts = [];
  for await (const part of request) { size += part.length; if (size > most) throw new Problem(413, 'That’s too big.'); parts.push(part); }
  try { return JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw new Problem(400, 'Send JSON.'); }
}

const local = {
  // The open window says it is still there every few seconds, and says goodbye when it closes (see the end of this file).
  'POST alive': async () => { seen(false); return { ok: true }; },
  // The network the wallet opens on next time. This run stays on its network: each keeps its own wallets and node.
  'PUT network': async request => {
    const { id } = await readJson(request, 1024);
    const net = OPEN.find(n => n.id === id);
    if (!net) throw new Problem(400, 'That network isn’t open.');
    await writeSafely(CHOSEN, `${net.id}\n`);
    return { next: net.id, now: NET.id };
  },
  'POST bye': async () => { seen(true); return { ok: true }; },
  'GET hello': async () => ({ desktop: true, version: VERSION, platform: platform(), data: DATA, settings, network: NET.id, networks: OPEN.map(n => ({ id: n.id, label: n.label })), adapters: Object.values(ADAPTERS).map(a => ({ name: a.name, title: a.title })) }),
  'GET vault': async () => {
    try { return JSON.parse(await readFile(FILES.vault, 'utf8')); } catch { return null; } // no wallet here yet
  },
  'PUT vault': async request => {
    const vault = await readJson(request);
    const watch = vault?.type === 'nostra-watch' && vault.version === 1; // watch-only: an address and nothing secret
    if (!/^0x[0-9a-f]{64}$/.test(vault?.address) || !(watch || (vault.type === 'nostra-wallet' && typeof vault.data === 'string'))) throw new Problem(400, 'That isn’t a locked Nostra wallet.');
    if (existsSync(FILES.vault)) {
      const old = JSON.parse(await readFile(FILES.vault, 'utf8'));
      if (old.address !== vault.address && !vault.replace && old.type !== 'nostra-watch') throw new Problem(409, 'This computer already has a different wallet. Remove it first.');
      if (old.address !== vault.address) {
        // Another wallet takes its place: the old file is kept beside it under its own dated name, never written over.
        if (old.type !== 'nostra-watch') await writeSafely(path.join(DATA, `replaced-wallet-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(old, null, 2));
      } else {
        // The same wallet locked again (a new password, or its own words restored): no copy locked with the old
        // password is kept, so the old password stops opening anything. An older app kept one here: it goes too, but
        // only if it is this same wallet (a copy of a different wallet is left alone).
        const previous = path.join(DATA, 'wallet.previous.json');
        const kept = await readFile(previous, 'utf8').then(text => JSON.parse(text)).catch(() => null);
        if (kept?.address === vault.address) await rm(previous, { force: true });
      }
    }
    delete vault.replace;
    await writeSafely(FILES.vault, JSON.stringify(vault, null, 2));
    return { saved: true };
  },
  // Not deleted: moved aside, so it can still be brought back by hand.
  'DELETE vault': async () => {
    if (!existsSync(FILES.vault)) return { removed: false };
    const aside = path.join(DATA, `removed-wallet-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    await rename(FILES.vault, aside);
    miner.stop();
    return { removed: true, keptAs: path.basename(aside) };
  },
  'GET settings': async () => settings,
  'PUT settings': async request => {
    settings = cleanSettings(await readJson(request));
    await writeSafely(FILES.settings, JSON.stringify(settings, null, 2));
    miner.setNode(nodeFor());
    return settings;
  },
  'GET miner': async () => miner.snapshot(),
  'POST miner/start': async request => {
    const { address, threads, algorithm } = await readJson(request);
    try { return miner.start({ address, threads, algorithm }); } catch (error) { throw new Problem(400, error.message); }
  },
  'POST miner/stop': async () => miner.stop(),
};

// Several wallets, each in its own folder (a slot). The page asks for things by key, the same keys the website
// keeps in the browser, and each key is one file here:
//   wallets            wallets.json                the list: ids, names and public addresses, and which one is open
//   vault:<id>         wallets/<id>/wallet.json    that wallet's locked file (or a watched address)
//   data:<id>:<name>   wallets/<id>/<name>.json    its account names, address book, payment labels, last network
//   vault, data:<name> wallet.json, <name>.json    where the app kept its one wallet before; the page moves it into
//                                                  the list once, and the old file is then set aside, never deleted
// A locked wallet file is never written over by a wallet with a different address, and never deleted: removing a
// wallet moves its file to removed-wallet-<date>.json in the app's folder.
const SLOT = 'w[0-9a-z]{4,40}';
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const isLocked = v => v?.type === 'nostra-wallet' && typeof v.data === 'string';
const isWatched = v => v?.type === 'nostra-watch' && v.version === 1;
const goodVault = v => /^0x[0-9a-f]{64}$/.test(v?.address) && (isWatched(v) || isLocked(v));
const readJsonFile = file => readFile(file, 'utf8').then(text => JSON.parse(text), () => null);
function place(key) {
  let m;
  if (key === 'wallets') return { kind: 'list', file: path.join(DATA, 'wallets.json') };
  if (key === 'vault') return { kind: 'vault', file: FILES.vault, old: true };
  if ((m = new RegExp(`^vault:(${SLOT})$`).exec(key))) return { kind: 'vault', file: path.join(DATA, 'wallets', m[1], 'wallet.json'), slot: m[1] };
  if ((m = /^data:([a-z]+)$/.exec(key)) && DATA_NAMES.includes(m[1])) return { kind: 'data', file: path.join(DATA, `${m[1]}.json`), old: true };
  if ((m = new RegExp(`^data:(${SLOT}):([a-z]+)$`).exec(key)) && DATA_NAMES.includes(m[2])) return { kind: 'data', file: path.join(DATA, 'wallets', m[1], `${m[2]}.json`), slot: m[1] };
  throw new Problem(404, 'Not here.');
}
function cleanList(input) {
  const ok = input && Array.isArray(input.list) && input.list.length <= 200 && input.list.every(w => new RegExp(`^${SLOT}$`).test(w?.id) && /^0x[0-9a-f]{64}$/.test(w.address) && ['keys', 'watch'].includes(w.kind) && typeof w.name === 'string' && w.name.length <= 80);
  if (!ok || new Set(input.list.map(w => w.id)).size !== input.list.length) throw new Problem(400, 'That isn’t a wallet list.');
  const list = input.list.map(w => ({ id: w.id, name: w.name, kind: w.kind, address: w.address, added: Number(w.added) || Date.now() }));
  return { v: 1, current: list.some(w => w.id === input.current) ? input.current : (list[0]?.id ?? ''), list };
}
// A slot's folder goes once nothing is left in it.
const tidy = async slot => { if (slot) await rmdir(path.join(DATA, 'wallets', slot)).catch(() => {}); };
// Does another place already hold this exact locked file? Then setting this one aside is a move, not a removal.
async function heldElsewhere(vault, file) {
  const places = [FILES.vault, ...(await readdir(path.join(DATA, 'wallets')).catch(() => [])).map(id => path.join(DATA, 'wallets', id, 'wallet.json'))];
  for (const other of places) { if (other === file) continue; const v = await readJsonFile(other); if (v && v.address === vault.address && v.data === vault.data) return true; }
  return false;
}
async function setAside(file) {
  const vault = await readJsonFile(file);
  if (!isLocked(vault)) { await rm(file, { force: true }); return null; } // a watched address holds nothing secret
  const aside = path.join(DATA, `${(await heldElsewhere(vault, file)) ? 'moved' : 'removed'}-wallet-${stamp()}-${randomBytes(2).toString('hex')}.json`);
  await rename(file, aside);
  return path.basename(aside);
}
// core/fileproof.js, loaded when first needed (it brings the signature code).
let fileProof = null;
const proofOk = async () => (fileProof ??= (await import('./core/fileproof.js')).checkFileProof);
async function kvRoute(request, key) {
  const at = place(key);
  if (request.method === 'GET') return { value: await readJsonFile(at.file) };
  if (request.method === 'DELETE') {
    if (at.kind === 'list') throw new Problem(405, 'Not allowed.');
    if (!existsSync(at.file)) return { removed: false };
    let keptAs = null;
    if (at.kind === 'vault') { keptAs = await setAside(at.file); miner.stop(); } else await rm(at.file, { force: true });
    await tidy(at.slot);
    return { removed: true, ...(keptAs && { keptAs }) };
  }
  if (request.method !== 'PUT') throw new Problem(405, 'Not allowed.');
  const { value } = await readJson(request, 1024 * 1024);
  if (at.kind === 'list') { const list = cleanList(value); await writeSafely(at.file, JSON.stringify(list, null, 2)); return { saved: true }; }
  if (at.kind === 'data') { await writeSafely(at.file, JSON.stringify(value ?? null, null, 2)); return { saved: true }; }
  if (!goodVault(value)) throw new Problem(400, 'That isn’t a locked Nostra wallet.');
  const old = await readJsonFile(at.file);
  // Only the same wallet (a new password, or its own words restored) or a watched address may be written over.
  if (isLocked(old) && old.address !== value.address) throw new Problem(409, 'This place already holds a different wallet. Add the new one as another wallet.');
  // A watched address never takes the place of a locked wallet file.
  if (isLocked(old) && !isLocked(value)) throw new Problem(409, 'This place holds a locked wallet. A watched address can’t replace it.');
  const vault = { ...value }; delete vault.replace; delete vault.proof;
  if (isLocked(old)) {
    // An older file only gets its network line written in, outside the lock: every other byte stays the same.
    const plain = v => JSON.stringify(Object.entries(v).filter(([k]) => k !== 'network').sort(([a], [b]) => (a < b ? -1 : 1)));
    const stampOnly = !old.network && typeof vault.network === 'string' && plain(old) === plain(vault);
    const unchanged = JSON.stringify(old) === JSON.stringify(vault);
    if (!stampOnly && !unchanged) {
      if (!(await proofOk())(value.proof, old.address, vault.data)) throw new Problem(409, 'Only this wallet, opened with its password or its 24 words, can replace its file. Nothing was changed.');
      // The file it replaces is kept beside it, so nothing is ever lost by a write.
      await writeSafely(path.join(DATA, `replaced-wallet-${stamp()}-${randomBytes(2).toString('hex')}.json`), JSON.stringify(old, null, 2));
    }
  }
  await writeSafely(at.file, JSON.stringify(vault, null, 2));
  return { saved: true };
}

// GET or PUT data/<name>: the address book, payment labels, account names, the network last seen.
async function dataRoute(request, name) {
  if (!DATA_NAMES.includes(name)) throw new Problem(404, 'Not here.');
  const file = path.join(DATA, `${name}.json`);
  if (request.method === 'GET') { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; } }
  if (request.method !== 'PUT') throw new Problem(405, 'Not allowed.');
  const { value } = await readJson(request, 1024 * 1024);
  await writeSafely(file, JSON.stringify(value ?? null, null, 2));
  return { saved: true };
}

// Subresource Integrity for website mode: every script the page may load is listed in an import map with its
// SHA-384, and the browser refuses any file that doesn't match. Worked out from the files as they are now.
const sums = new Map();
async function sum(file) {
  const { mtimeMs } = await stat(file), known = sums.get(file);
  if (known?.at === mtimeMs) return known.value;
  const value = `sha384-${createHash('sha384').update(await readFile(file)).digest('base64')}`;
  sums.set(file, { at: mtimeMs, value });
  return value;
}
async function scripts(dir, prefix, out = {}) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'data' || e.name === 'node_modules' || e.name === 'test') continue;
    const file = path.join(dir, e.name);
    if (e.isDirectory()) await scripts(file, `${prefix}${e.name}/`, out);
    else if (e.name.endsWith('.js')) out[`${prefix}${e.name}`] = await sum(file);
  }
  return out;
}
async function integrity() {
  const map = {};
  for (const [prefix, root, allowed] of ROOTS) if (!allowed || allowed.includes('.js')) Object.assign(map, await scripts(root, prefix));
  return map;
}

async function proxy(request, response, url) {
  // The faucet signs one gift at a time and can take a while, so it gets a longer wait than other requests (the
  // wallet's own wait for it is 60 seconds).
  const target = new URL(`${settings.node}${url.pathname}${url.search}`);
  const client = target.protocol === 'https:' ? (await import('node:https')).default : http;
  const out = client.request(target, { method: request.method, headers: { 'content-type': request.headers['content-type'] ?? 'application/json' }, timeout: url.pathname === '/api/faucet' ? 65_000 : 15_000 }, answer => {
    response.writeHead(answer.statusCode, { 'content-type': 'application/json', ...HEADERS });
    answer.pipe(response);
  });
  out.on('timeout', () => out.destroy(new Error('timeout')));
  out.on('error', () => {
    if (response.headersSent) return response.destroy();
    response.writeHead(502, { 'content-type': 'application/json', ...HEADERS }).end(JSON.stringify({ error: 'Can’t reach the node. Check that it’s running, or change its address in Settings.' }));
  });
  request.pipe(out);
}

// Every module app.js loads up front (its static imports, not the screens it loads later), so the browser fetches
// them all at once instead of one level of imports at a time.
async function preloads(map) {
  const roots = ROOTS.map(([prefix, root]) => [prefix, root]), seen = new Set();
  const toUrl = file => { for (const [prefix, root] of roots) if (file.startsWith(root + path.sep)) return prefix + path.relative(root, file).split(path.sep).join('/'); return null; };
  const fromUrl = url => { for (const [prefix, root] of roots) if (url.startsWith(prefix)) return path.join(root, url.slice(prefix.length)); return null; };
  const walk = async file => {
    const url = toUrl(file); if (!url || seen.has(url)) return; seen.add(url);
    const text = await readFile(file, 'utf8').catch(() => '');
    for (const m of text.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/gm)) {
      const spec = m[1], next = spec.startsWith('/') ? fromUrl(spec) : path.resolve(path.dirname(file), spec);
      if (next) await walk(next);
    }
  };
  await walk(path.join(APP, 'ui', 'js', 'app.js'));
  seen.delete('/ui/js/app.js');
  return [...seen].filter(u => map[u]).map(u => `<link rel="modulepreload" href="${u}" integrity="${map[u]}">\n`).join('');
}

async function page() {
  // Read fresh each time, so an updated page never meets an older one kept in memory.
  const indexHtml = await readFile(path.join(APP, 'ui', 'index.html'), 'utf8');
  // The page carries no secret: the window signs in with the one-time code in its address (see newCode).
  const own = inline(indexHtml);
  if (DESKTOP) return { html: indexHtml.replace('<meta name="nostra-mode" content="web">', '<meta name="nostra-mode" content="desktop">'), csp: csp(own) };
  const map = await integrity();
  const body = JSON.stringify({ imports: {}, integrity: map }), importmap = `<script type="importmap">${body}</script>`;
  const hash = `sha256-${createHash('sha256').update(body).digest('base64')}`;
  const html = indexHtml
    .replace('<link rel="stylesheet" href="ui/style.css">', `<link rel="stylesheet" href="ui/style.css" integrity="${await sum(path.join(APP, 'ui', 'style.css'))}">`)
    .replace('<link rel="stylesheet" href="ui/kit.css">', `<link rel="stylesheet" href="ui/kit.css" integrity="${await sum(path.join(APP, 'ui', 'kit.css'))}">`)
    .replace('<script type="module" src="ui/js/app.js"></script>', `${importmap}\n${await preloads(map)}<script type="module" src="ui/js/app.js" integrity="${map['/ui/js/app.js']}"></script>`)
    .replace('</head>', '<link rel="manifest" href="manifest.webmanifest">\n</head>');
  return { html, csp: csp({ scripts: [hash, ...own.scripts], styles: own.styles }) };
}

const server = http.createServer(async (request, response) => {
  const send = (code, body, type = 'application/json') => response.writeHead(code, { 'content-type': type, ...HEADERS }).end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  try {
    // Only this computer, by its own name: this blocks other websites that point a name at 127.0.0.1.
    if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(request.headers.host)) return send(403, { error: 'Not allowed.' });
    const url = new URL(request.url, `http://127.0.0.1:${PORT}`);
    if (url.pathname.startsWith('/api/')) {
      // Only the wallet's own page may use the node through this app: other websites open in the browser can
      // reach 127.0.0.1 too, and browsers say where a request comes from.
      const origin = request.headers.origin, site = request.headers['sec-fetch-site'];
      if ((origin && ![`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`].includes(origin)) || (site && !['same-origin', 'none'].includes(site))) return send(403, { error: 'Not allowed.' });
      return await proxy(request, response, url);
    }
    if (url.pathname.startsWith('/local/')) {
      const sub = decodeURIComponent(url.pathname.slice(7)), data = /^data\/([a-z]+)$/.exec(sub), kv = /^kv\/([a-z0-9:]{1,80})$/.exec(sub);
      const route = kv ? r => kvRoute(r, kv[1]) : data ? r => dataRoute(r, data[1]) : local[`${request.method} ${sub}`];
      if (DESKTOP && request.method === 'POST' && sub === 'session') {
        const token = swapCode((await readJson(request, 1024)).code);
        return token ? send(200, { token }) : send(403, { error: 'Not allowed.' });
      }
      if (DESKTOP && request.method === 'POST' && sub === 'launch') {
        return same((await readJson(request, 1024)).key, LAUNCH_KEY) ? send(200, { code: newCode() }) : send(403, { error: 'Not allowed.' });
      }
      if (!DESKTOP || !route) return send(404, { error: 'Not here.' });
      if (!sameToken(request.headers['x-nostra-token'])) return send(403, { error: 'Not allowed.' });
      return send(200, await route(request));
    }
    if (request.method !== 'GET') return send(405, { error: 'Not allowed.' });
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const { html, csp: policy } = await page();
      return response.writeHead(200, { 'content-type': TYPES['.html'], ...HEADERS, 'content-security-policy': policy }).end(html);
    }
    if (TOP_FILES[url.pathname]) {
      if (DESKTOP) return send(404, '', 'text/plain'); // the desktop app is always online on this computer
      return send(200, await readFile(TOP_FILES[url.pathname]), TYPES[path.extname(url.pathname)]);
    }
    const pathname = decodeURIComponent(url.pathname);
    const found = ROOTS.find(([prefix]) => pathname.startsWith(prefix));
    if (!found) return send(404, '', 'text/plain');
    const [prefix, root, allowed] = found;
    const file = path.join(root, pathname.slice(prefix.length));
    const type = TYPES[path.extname(file)];
    if (!type || (allowed && !allowed.includes(path.extname(file))) || !file.startsWith(root + path.sep)
      || path.relative(root, file).split(path.sep).some(part => part.startsWith('.') || part === 'data' || part === 'node_modules')) return send(404, '', 'text/plain');
    send(200, await readFile(file), type);
  } catch (error) {
    if (error instanceof Problem) return send(error.code, { error: error.message });
    if (error.code === 'ENOENT') return send(404, '', 'text/plain');
    log(`Problem: ${error.message}`);
    send(500, { error: 'Something went wrong in the wallet app.' });
  }
});

// Opens the wallet in its own window: a Chromium-based browser's app mode when one is installed, else the default browser.
function openWindow(url) {
  const candidates = {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
    win32: [`${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`],
    linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/usr/bin/brave-browser'],
  }[platform()] ?? [];
  const browser = candidates.find(file => file && existsSync(file));
  const detached = { detached: true, stdio: 'ignore' };
  if (browser) {
    spawn(browser, [`--app=${url}`, `--user-data-dir=${path.join(ROOT, 'window')}`, '--window-size=1320,860', '--class=NostraWallet', '--no-first-run', '--no-default-browser-check', '--disable-extensions'], detached).unref();
  } else if (platform() === 'darwin') spawn('open', [url], detached).unref();
  else if (platform() === 'win32') spawn('cmd', ['/c', 'start', '', url], detached).unref();
  else spawn('xdg-open', [url], detached).unref();
}

// Started by double-click (--app) there is no terminal to stop the wallet from, so it stops itself once its window is
// gone: a little after the window says goodbye (a reload says hello again at once), or after three minutes of silence.
let quitAt = Infinity;
function seen(leaving) { quitAt = Date.now() + (leaving ? 12_000 : 180_000); }
if (options.app) setInterval(() => { if (Date.now() > quitAt) quit(); }, 2000).unref();

await loadSettings();
miner.setNode(nodeFor());
if (DESKTOP) { await mkdir(DATA, { recursive: true, mode: 0o700 }); if (options.network) await writeSafely(CHOSEN, `${NET.id}\n`); }

// When Settings names the node on this computer and nothing answers there, the wallet starts the node that comes
// with it, connected to the app's network. Any other node is used as it is. The node's saved blocks live next to the
// wallet file, in a folder of their own per network (node-testnet).
// The testnet's node joins the testnet's public node. The rehearsal's and the mainnet's dial their seeds by themselves
// (seed1-3.nostra.sh) when given no --peer.
const PEER = NET.node ? `${new URL(NET.node).host}:${NET.port}` : '';
let ownNode = null;
async function ensureNode() {
  if (!DESKTOP || options.node || settings.node !== LOCAL_NODE || !existsSync(path.join(CHAIN, 'start.js'))) return;
  try { await fetch(`${settings.node}/api/status`, { signal: AbortSignal.timeout(2000) }); return; } catch { /* nothing runs there yet */ }
  // The chain code that comes with the app must know this network (its list has no mainnet until the mainnet opens).
  const known = await import(pathToFileURL(path.join(CHAIN, 'rules.js')).href).then(r => Boolean(r.NETWORKS?.[NET.id]), () => false);
  if (!known) { log(`The node that comes with this wallet can’t join the ${NET.label.toLowerCase()} yet. Use a node that can, in Settings.`); return; }
  ownNode = spawn(process.execPath, [path.join(CHAIN, 'start.js'), '--network', NET.id, '--port', String(NET.port), '--api', String(NET.api), '--folder', path.join(DATA, `node-${NET.id}`), ...(PEER ? ['--peer', PEER] : [])], { stdio: 'ignore' });
  ownNode.on('exit', () => { ownNode = null; }).on('error', error => { ownNode = null; log(`The node didn’t start: ${error.message}`); });
  log(`Started a node on the ${NET.title} (${NET.name})${PEER ? `, connected to ${PEER}` : ''}.`);
}
process.on('exit', () => ownNode?.kill());
await ensureNode();
server.listen(PORT, '127.0.0.1', async () => {
  const url = `http://127.0.0.1:${PORT}/`;
  // Written only once this app holds the port: a second start must find the running app's key, not replace it.
  if (DESKTOP) await writeSafely(LAUNCH_FILE, `${LAUNCH_KEY}\n`);
  log(`Nostra wallet (${DESKTOP ? 'desktop' : 'website'} mode): ${url}`);
  log(`Node: ${settings.node}`);
  log(`Network: ${NET.kind === 'main' ? 'Nostra mainnet' : NET.title} (${NET.name})`);
  if (DESKTOP) log(`Wallet files: ${DATA}`);
  if (DESKTOP && options['no-open']) log(`Open it here (the link works once): ${url}?launch=${newCode()}`);
  if (!options['no-open']) openWindow(`${url}?launch=${newCode()}`);
});
server.on('error', async error => {
  if (error.code === 'EADDRINUSE' && DESKTOP && !options['no-open']) {
    // The wallet is already running (a second double-click): show its window again instead of starting twice.
    const url = `http://127.0.0.1:${PORT}/`;
    const page = await fetch(url, { signal: AbortSignal.timeout(3000) }).then(r => r.text()).catch(() => '');
    if (page.includes('name="nostra-mode" content="desktop"')) {
      // The running app's launch key file is this computer user's own: with it, the running app gives a sign-in code.
      const key = (await readFile(LAUNCH_FILE, 'utf8').catch(() => '')).trim();
      const code = key ? await fetch(`${url}local/launch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }), signal: AbortSignal.timeout(3000) }).then(r => (r.ok ? r.json() : {})).then(a => a.code ?? '').catch(() => '') : '';
      log('The wallet is already running. Opening its window.'); openWindow(code ? `${url}?launch=${code}` : url); setTimeout(() => process.exit(0), 300); return;
    }
  }
  console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is busy. The wallet may already be open, or choose another with --port.` : error.message);
  process.exit(1);
});
function quit() { miner.stop(); server.close(); process.exit(); }
process.once('SIGINT', quit).once('SIGTERM', quit);
