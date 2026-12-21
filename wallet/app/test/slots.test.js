// Several wallets in the desktop app: each in its own folder, never written over by another, never deleted.
// And the build that makes the desktop app from the website wallet. Run: node --test wallet/app/test/slots.test.js
import { addressFor, keysFor } from '../core/phrase.js';
import { makeFileProof } from '../core/fileproof.js';
import { signIn } from './signin.js';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { after } from 'node:test';

const APP = path.resolve(import.meta.dirname, '..');
const TMP = path.join(APP, 'test', '.tmp-slots'); // inside the project, removed after the tests
mkdirSync(TMP, { recursive: true });
after(() => rmSync(TMP, { recursive: true, force: true }));

const A = `0x${'a1'.repeat(32)}`, B = `0x${'b2'.repeat(32)}`, C = `0x${'c3'.repeat(32)}`;
const locked = (address, data = 'aa') => ({ type: 'nostra-wallet', version: 2, address, data, kdf: {}, cipher: {} });
const watched = address => ({ type: 'nostra-watch', version: 1, address });
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const WORDS = new Uint8Array(32).fill(3); // a throwaway wallet's secret, for these tests only

let nextPort = 4500 + Math.floor(Math.random() * 30);
async function app(data, extra = []) {
  const port = nextPort++;
  // No node is needed for these routes: an address where nothing answers is enough.
  const child = spawn(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--port', String(port), '--data', data, '--node', 'http://127.0.0.1:9', ...(extra.includes('--network') ? [] : ['--network', 'testnet']), ...extra], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { child.stdout.on('data', d => String(d).includes('http://') && resolve()); child.once('exit', reject); setTimeout(reject, 10_000); });
  const base = `http://127.0.0.1:${port}`;
  const page = await (await fetch(`${base}/`)).text(), token = await signIn(base, data);
  const kv = (key, method = 'GET', value) => fetch(`${base}/local/kv/${encodeURIComponent(key)}`, { method, headers: { 'x-nostra-token': token, 'content-type': 'application/json' }, body: method === 'PUT' ? JSON.stringify({ value }) : undefined });
  const get = async key => (await (await kv(key)).json()).value;
  return { base, page, token, kv, get, stop: () => child.kill() };
}

test('wallet slots: each wallet has its own folder, and a locked file is never written over by another wallet', { timeout: 30_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'data-'));
  const { base, kv, get, stop } = await app(data);
  try {
    assert.equal((await fetch(`${base}/local/kv/wallets`)).status, 403, 'no token, no answer');
    assert.equal((await fetch(`${base}/local/kv/wallets`, { headers: { 'x-nostra-token': 'wrong' } })).status, 403);
    assert.equal(await get('wallets'), null, 'nothing here yet');
    assert.equal(await get('vault:wone1'), null);

    // Two wallets, side by side.
    assert.equal((await kv('vault:wone1', 'PUT', locked(A))).status, 200);
    assert.equal((await kv('vault:wtwo2', 'PUT', locked(B))).status, 200);
    assert.equal(read(path.join(data, 'wallets', 'wone1', 'wallet.json')).address, A);
    assert.equal(read(path.join(data, 'wallets', 'wtwo2', 'wallet.json')).address, B);
    if (process.platform !== 'win32') assert.equal(statSync(path.join(data, 'wallets', 'wone1', 'wallet.json')).mode & 0o777, 0o600, 'only this user can read the file');
    assert.deepEqual(await get('vault:wtwo2'), locked(B));

    // A different wallet never lands on top of a locked file, whatever the page asks.
    assert.equal((await kv('vault:wone1', 'PUT', locked(B))).status, 409);
    assert.equal((await kv('vault:wone1', 'PUT', { ...locked(C), replace: true })).status, 409, 'not even when asked to replace');
    assert.equal((await kv('vault:wone1', 'PUT', watched(A))).status, 409, 'a watched address doesn’t replace a locked wallet');
    assert.equal(read(path.join(data, 'wallets', 'wone1', 'wallet.json')).data, 'aa', 'the first wallet is untouched');
    // Not even the same address, without the wallet's own proof: a program that isn't the wallet's window can't
    // swap the file for one it made.
    assert.equal((await kv('vault:wone1', 'PUT', locked(A, 'bb'))).status, 409);
    assert.equal(read(path.join(data, 'wallets', 'wone1', 'wallet.json')).data, 'aa', 'untouched');
    // A real wallet: a new password is saved in the same place only with a proof signed by its own first keys,
    // and the file it replaces is kept beside the wallets.
    const R = addressFor(WORDS), first = keysFor(WORDS, 0, 0);
    assert.equal((await kv('vault:wreal5', 'PUT', locked(R))).status, 200);
    assert.equal((await kv('vault:wreal5', 'PUT', { ...locked(R, 'bb'), proof: makeFileProof(first, R, 'cc') })).status, 409, 'a proof for another file doesn’t count');
    assert.equal((await kv('vault:wreal5', 'PUT', { ...locked(R, 'bb'), proof: makeFileProof(keysFor(new Uint8Array(32).fill(5), 0, 0), R, 'bb') })).status, 409, 'nor one by other keys');
    assert.equal((await kv('vault:wreal5', 'PUT', { ...locked(R, 'bb'), proof: makeFileProof(first, R, 'bb') })).status, 200);
    const now = read(path.join(data, 'wallets', 'wreal5', 'wallet.json'));
    assert.equal(now.data, 'bb'); assert.equal('proof' in now, false, 'the proof isn’t kept in the file');
    assert.deepEqual(readdirSync(path.join(data, 'wallets', 'wreal5')), ['wallet.json']);
    const replaced = readdirSync(data).filter(f => f.startsWith('replaced-wallet-'));
    assert.equal(replaced.length, 1); assert.equal(read(path.join(data, replaced[0])).data, 'aa', 'the old file is kept');
    // An older file only gets its network line written in: no proof needed, every other byte the same.
    assert.equal((await kv('vault:wreal5', 'PUT', { ...locked(R, 'bb'), network: 'nostra-testnet-1' })).status, 200);
    assert.equal((await kv('vault:wreal5', 'PUT', { ...locked(R, 'bb'), network: 'nostra-rehearsal-1' })).status, 409, 'but never changed after');
    // A watched address gives way to its own keys, or to another wallet.
    assert.equal((await kv('vault:wsee3', 'PUT', watched(C))).status, 200);
    assert.equal((await kv('vault:wsee3', 'PUT', locked(C))).status, 200);
    // Only real wallet files are taken.
    for (const bad of [{ type: 'nope' }, { ...locked(A), address: '0x12' }, { type: 'nostra-wallet', address: A }, null, 'text']) assert.equal((await kv('vault:wbad4', 'PUT', bad)).status, 400);
    assert.ok(!existsSync(path.join(data, 'wallets', 'wbad4')));

    // The list: ids, names and public addresses only.
    const list = { v: 1, current: 'wtwo2', list: [{ id: 'wone1', name: 'Wallet I', kind: 'keys', address: A, added: 1 }, { id: 'wtwo2', name: 'Wallet II', kind: 'keys', address: B, added: 2, extra: 'dropped' }] };
    assert.equal((await kv('wallets', 'PUT', list)).status, 200);
    const saved = await get('wallets');
    assert.equal(saved.current, 'wtwo2');
    assert.deepEqual(saved.list.map(w => Object.keys(w).sort().join()), ['added,address,id,kind,name', 'added,address,id,kind,name']);
    for (const bad of [{ list: 'x' }, { list: [{ id: '../x', name: 'n', kind: 'keys', address: A }] }, { list: [{ id: 'wone1', name: 'n', kind: 'other', address: A }] }, { list: [list.list[0], list.list[0]] }]) assert.equal((await kv('wallets', 'PUT', bad)).status, 400);
    assert.equal((await kv('wallets', 'DELETE')).status, 405, 'the list itself is never deleted');
    assert.equal((await get('wallets')).list.length, 2);

    // Each wallet's own names and labels.
    assert.equal((await kv('data:wone1:book', 'PUT', [{ name: 'Alice', address: B }])).status, 200);
    assert.equal((await kv('data:wtwo2:book', 'PUT', [{ name: 'Bob', address: A }])).status, 200);
    assert.deepEqual(await get('data:wone1:book'), [{ name: 'Alice', address: B }]);
    assert.deepEqual(await get('data:wtwo2:book'), [{ name: 'Bob', address: A }]);
    assert.equal(await get('data:wone1:labels'), null);

    // Only known keys, and no way out of the app's folder.
    for (const key of ['secrets', 'data:wone1:secrets', 'vault:../../x', 'vault:WONE1', 'vault:w', 'data:../book', 'vault:wone1/../../wallet']) assert.equal((await kv(key, 'PUT', locked(A))).status, 404, key);
    assert.equal((await kv('vault:wone1', 'POST')).status, 405);

    // Removing a wallet moves its locked file aside. It is never deleted.
    const gone = await (await kv('vault:wtwo2', 'DELETE')).json();
    assert.equal(gone.removed, true);
    assert.match(gone.keptAs, /^removed-wallet-/);
    assert.equal(read(path.join(data, gone.keptAs)).address, B, 'the removed wallet can still be brought back by hand');
    assert.equal((await kv('data:wtwo2:book', 'DELETE')).status, 200);
    assert.ok(!existsSync(path.join(data, 'wallets', 'wtwo2')), 'the empty folder goes');
    assert.equal((await (await kv('vault:wtwo2', 'DELETE')).json()).removed, false);
    assert.equal(read(path.join(data, 'wallets', 'wone1', 'wallet.json')).address, A, 'the other wallet is untouched');
  } finally { stop(); rmSync(data, { recursive: true, force: true }); }
});

// The page's own code (ui/js/host.js, the same file the window runs) against the real app, with the few browser
// things it touches stood in for.
test('the wallet list works in the desktop app as on the website: add, switch, rename, remove, and an older app’s one wallet moves in', { timeout: 30_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'data-'));
  // An older desktop app left one wallet here, with its address book.
  writeFileSync(path.join(data, 'wallet.json'), JSON.stringify(locked(A, 'old')));
  writeFileSync(path.join(data, 'book.json'), JSON.stringify([{ name: 'Alice', address: B }]));
  const { base, token, stop } = await app(data);
  const realFetch = globalThis.fetch;
  try {
    const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
    globalThis.document = { querySelector: () => ({ content: 'desktop', dataset: {} }) };
    globalThis.sessionStorage = memory(); globalThis.localStorage = memory();
    globalThis.sessionStorage.setItem('nostra-session', token); // this window signed in earlier (see desktop/idb.js)
    globalThis.location = { reload() {}, origin: base };
    globalThis.fetch = (url, options) => realFetch(String(url).startsWith('/') ? base + url : url, options);
    const { host, DESKTOP } = await import('../ui/js/host.js');
    assert.equal(DESKTOP, true);
    assert.equal(host.kind, 'desktop');
    assert.equal(host.multi, true, 'the desktop app holds several wallets');
    assert.equal(host.miner.native, true, 'and still mines in its own threads');
    assert.equal((await host.hello()).desktop, true);

    // The old single wallet becomes the first wallet in the list, with its address book.
    let w = await host.wallets();
    assert.equal(w.list.length, 1);
    assert.equal(w.list[0].address, A); assert.equal(w.list[0].name, 'Wallet I'); assert.equal(w.current, w.list[0].id);
    const first = w.list[0].id;
    assert.deepEqual(await host.loadVault(), locked(A, 'old'));
    assert.deepEqual(await host.data('book'), [{ name: 'Alice', address: B }]);
    assert.deepEqual(read(path.join(data, 'wallets', first, 'wallet.json')), locked(A, 'old'));
    assert.ok(!existsSync(path.join(data, 'wallet.json')) && !existsSync(path.join(data, 'book.json')), 'the old places are empty');
    const moved = readdirSync(data).filter(f => f.startsWith('moved-wallet-'));
    assert.equal(moved.length, 1, 'the old file is set aside, not deleted');
    assert.deepEqual(read(path.join(data, moved[0])), locked(A, 'old'));

    // A second wallet, and a watched address.
    const second = await host.addWallet(locked(B));
    assert.equal(second.name, 'Wallet II');
    await host.addWallet(watched(C));
    w = await host.wallets();
    assert.deepEqual(w.list.map(x => [x.kind, x.address]), [['keys', A], ['keys', B], ['watch', C]]);
    await assert.rejects(host.addWallet(locked(B)), /already here/);
    // Each has its own file and its own labels.
    await host.useWallet(second.id);
    assert.equal((await host.loadVault()).address, B);
    assert.equal(await host.data('book'), null);
    await host.saveData('labels', { x: 'rent' });
    await host.useWallet(first);
    assert.equal((await host.loadVault()).address, A);
    assert.equal(await host.data('labels'), null);
    assert.deepEqual(read(path.join(data, 'wallets', second.id, 'labels.json')), { x: 'rent' });
    // Saving over the open wallet with a different one is refused; the same one needs its own proof.
    await assert.rejects(host.saveVault(locked(B), true), /different wallet/);
    await assert.rejects(host.saveVault(locked(A, 'new')), /Only this wallet/);
    assert.equal(read(path.join(data, 'wallets', first, 'wallet.json')).data, 'old');
    // Rename and remove.
    await host.renameWallet(second.id, 'Savings');
    assert.equal((await host.wallets()).list[1].name, 'Savings');
    assert.deepEqual(await host.removeWallet(second.id, 'keys'), { removed: true });
    w = await host.wallets();
    assert.deepEqual(w.list.map(x => x.address), [A, C]);
    assert.ok(!existsSync(path.join(data, 'wallets', second.id)));
    const removed = readdirSync(data).filter(f => f.startsWith('removed-wallet-'));
    assert.equal(removed.length, 1);
    assert.equal(read(path.join(data, removed[0])).address, B, 'the removed wallet’s locked file is kept');
    assert.equal(read(path.join(data, 'wallets.json')).list.length, 2, 'the list is a file too');
  } finally { globalThis.fetch = realFetch; stop(); rmSync(data, { recursive: true, force: true }); }
});

test('the desktop app is the website wallet: the copy is up to date, and the page has only the desktop parts', { timeout: 30_000 }, async () => {
  const check = spawnSync(process.execPath, [path.join(APP, 'make-desktop.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(check.status, 0, `run node wallet/app/make-desktop.mjs\n${check.stdout}${check.stderr}`);
  const html = readFileSync(path.join(APP, 'ui', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /integrity=|importmap|modulepreload|rel="manifest"/);
  const hostJs = readFileSync(path.join(APP, 'ui', 'js', 'host.js'), 'utf8');
  assert.doesNotMatch(hostJs, /holds one wallet for now/);
  assert.match(hostJs, /if \(DESKTOP\) Object\.assign\(host, desktopParts\);/);
  assert.match(readFileSync(path.join(APP, 'ui', 'js', 'idb.js'), 'utf8'), /\/local\/kv\//);
  assert.match(readFileSync(path.join(APP, 'ui', 'js', 'idb-web.js'), 'utf8'), /indexedDB\.open/);

  const data = mkdtempSync(path.join(TMP, 'data-'));
  const { base, page, stop } = await app(data);
  try {
    assert.match(page, /<meta name="nostra-mode" content="desktop">/);
    assert.doesNotMatch(page, /data-token|[0-9a-f]{48}/, 'no token in the page');
    assert.doesNotMatch(page, /integrity=|importmap/);
    const csp = (await fetch(`${base}/`)).headers.get('content-security-policy');
    assert.match(csp, /connect-src 'self'/); assert.doesNotMatch(csp, /https?:/, 'nothing from outside');
    // Every script and style the page names is served.
    for (const [, src] of page.matchAll(/<(?:script|link rel="stylesheet")[^>]*(?:src|href)="([^"]+)"/g)) assert.equal((await fetch(`${base}/${src}`)).status, 200, src);
    for (const file of ['ui/js/idb.js', 'ui/js/idb-web.js', 'ui/js/wallets.js', 'ui/js/screens/start.js', 'core/vault.js']) assert.equal((await fetch(`${base}/${file}`)).status, 200, file);
    assert.equal((await fetch(`${base}/ui/.from-web.json`)).status, 404, 'the build note is not served');
    assert.equal((await fetch(`${base}/sw.js`)).status, 404, 'no offline helper in the desktop app');
  } finally { stop(); rmSync(data, { recursive: true, force: true }); }
});
