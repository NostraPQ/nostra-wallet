// Tests for the newer wallet parts: accounts, the address book, payment requests, fees, history tools,
// the exposure checker, the miner rule, recovery, wiping keys, and the server's website-mode protections.
import { signIn } from './signin.js';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { after } from 'node:test';
import { decodePayment, keysAddress, signPayment, checkSignatures } from '../../../chain/payment.js';
import { addressFor, keysFor, wipeKeys, MAX_ACCOUNTS } from '../core/phrase.js';
import { cleanAccounts, defaultName, nextIndex, roman } from '../core/accounts.js';
import { addContact, checkRecipient, cleanBook, difference, removeContact } from '../core/book.js';
import { groups, paymentLink, readLink } from '../core/money.js';
import { feeFor, feeOptions, paymentSize, SIZES } from '../core/fees.js';
import { filterPayments, paymentsCsv } from '../core/csv.js';
import { classify } from '../core/exposure.js';
import { NETWORKS } from '../core/networks.js';
// These tests hold with the mainnet open or closed in the list.
const MAIN_OPEN = Boolean(NETWORKS.mainnet.genesis && !NETWORKS.mainnet.hidden);
import { shouldMine, timeToBlock } from '../core/minerule.js';
import { checkRecovery, prepareRecovery } from '../core/recovery.js';

const APP = path.resolve(import.meta.dirname, '..');
const ZERO = new Uint8Array(32);
const A = `0x${'ab'.repeat(32)}`, B = `0x${'cd'.repeat(32)}`;
const TMP = path.join(APP, 'test', '.tmp-features');
mkdirSync(TMP, { recursive: true });
after(() => rmSync(TMP, { recursive: true, force: true }));

test('accounts II, III… come from the same words, account I is unchanged, and each can sign', () => {
  const first = addressFor(ZERO), again = addressFor(ZERO, 0), second = addressFor(ZERO, 1), third = addressFor(ZERO, 2);
  assert.equal(first, again, 'account I is the wallet’s address, as before');
  assert.equal(first, keysAddress(keysFor(ZERO, 0)));
  assert.notEqual(first, second); assert.notEqual(second, third);
  assert.equal(addressFor(ZERO, 1), second, 'the same words always give the same account');
  const keys = keysFor(ZERO, 0, 1), net = { name: 'nostra-local' };
  const p = decodePayment(signPayment(keys, { to: B, amount: 5n, fee: 1n, nonce: 0n }, net), net);
  assert.equal(p.from, second);
  assert.ok(checkSignatures(p, net));
  assert.throws(() => keysFor(ZERO, 0, MAX_ACCOUNTS), /Accounts/);
  assert.equal(roman(1), 'I'); assert.equal(roman(4), 'IV'); assert.equal(roman(14), 'XIV');
  assert.equal(defaultName(2), 'Account III');
  const list = cleanAccounts([{ index: 2, name: '  Savings <b> ', address: B }, { index: 2, name: 'dup', address: A }, { index: 0, address: B }, { index: 5, address: '0x12' }], A);
  assert.deepEqual(list.map(a => [a.index, a.name, a.address]), [[0, 'Account I', A], [2, 'Savings b', B]]);
  assert.equal(nextIndex(list), 1);
});

test('key bytes can be wiped after use', () => {
  const keys = keysFor(ZERO);
  wipeKeys(keys);
  assert.ok(keys.lattice.secretKey.every(b => b === 0));
  assert.ok(keys.hash.secretKey.every(b => b === 0));
  assert.equal(addressFor(ZERO), keysAddress(keysFor(ZERO)), 'fresh keys are made again from the words');
});

test('the address book names addresses and warns about new ones and look-alikes', () => {
  let book = addContact([], { name: 'Alice', address: A }, 1);
  book = addContact(book, { name: 'Bob', address: B }, 2);
  assert.equal(checkRecipient(book, A).kind, 'saved');
  const oneOff = `${A.slice(0, 40)}ff${A.slice(42)}`;
  const near = checkRecipient(book, oneOff);
  assert.equal(near.kind, 'lookalike'); assert.equal(near.contact.name, 'Alice'); assert.equal(near.differs, difference(A, oneOff));
  const sameEnds = `${A.slice(0, 8)}${'0'.repeat(52)}${A.slice(-6)}`;
  assert.equal(checkRecipient(book, sameEnds).kind, 'lookalike', 'same start and end is a known trick');
  assert.equal(checkRecipient(book, `0x${'12'.repeat(32)}`).kind, 'new');
  assert.throws(() => addContact(book, { name: 'Eth', address: `0x${'ab'.repeat(20)}` }), /Ethereum/);
  assert.throws(() => addContact(book, { name: '', address: A }), /name/);
  assert.equal(removeContact(book, A).length, 1);
  assert.equal(cleanBook([{ name: 'x', address: 'nope' }, { name: 'y', address: A }]).length, 1);
});

test('payment requests: amount and note make a nostra: link, and reading it back fills in Send', () => {
  const link = paymentLink(A, '2.5', 'Lunch & coffee');
  assert.equal(link, `nostra:${A}?amount=2.5&note=Lunch%20%26%20coffee`);
  assert.deepEqual(readLink(link), { address: A, amount: '2.5', note: 'Lunch & coffee' });
  assert.deepEqual(readLink(`web+nostra:${A}?note=Hi`), { address: A, amount: '', note: 'Hi' });
  assert.equal(paymentLink(A, '', 'Just a note'), `nostra:${A}?note=Just%20a%20note`);
  assert.deepEqual([readLink(`nostra:${A}?amount=abc`).address, readLink(`nostra:${A}?amount=abc`).amount], [A, ''], 'the address is kept, and the amount’s problem is said');
  assert.equal(readLink(`nostra:0x${'ab'.repeat(20)}`), null, 'Ethereum addresses are never read as payment links');
  assert.equal(groups(`0x${'1234'.repeat(16)}`), `0x ${'1234 '.repeat(16).trim()}`);
});

test('fees: normal is the lowest the node takes, fast pays more, more again when many are waiting', () => {
  assert.deepEqual(feeOptions('100000'), { normal: 100000n, fast: 300000n });
  assert.equal(feeOptions(100000n, 500).fast, 1000000n);
  // Priced by size: 0.0001 coins for each 1,000 bytes, rounded up. The short form costs less.
  assert.equal(feeFor(SIZES.payment), 132_100n);
  assert.equal(feeFor(1001), 10_010n);
  assert.deepEqual(feeOptions({ size: paymentSize({ keysStored: true }), perKB: '10000' }), { normal: 112_580n, fast: 337_740n });
  assert.equal(paymentSize({ keysStored: false, generation: 0 }), SIZES.payment);
});

test('history: search, filters, labels and CSV export', () => {
  const pays = [
    { id: 'aa11', from: A, to: B, amount: '150000000', fee: '100000', time: 1_700_000_000, height: 5 },
    { id: 'bb22', from: B, to: A, amount: '250000000', fee: '100000', time: 1_700_000_100, height: 0 },
  ];
  const labels = { bb22: '=Rent, May' };
  assert.equal(filterPayments(pays, A, { kind: 'out' }).length, 1);
  assert.equal(filterPayments(pays, A, { kind: 'waiting' })[0].id, 'bb22');
  assert.equal(filterPayments(pays, A, { kind: 'labelled', labels }).length, 1);
  assert.equal(filterPayments(pays, A, { text: 'rent', labels }).length, 1);
  assert.equal(filterPayments(pays, A, { text: '2.5' }).length, 1);
  const csv = paymentsCsv(pays, A, labels).split('\r\n');
  assert.match(csv[0], /^time \(UTC\),type,from,to,amount,fee/);
  assert.match(csv[1], /,sent,.*,1\.5,0\.001,in a block,5,0xaa11,$/);
  assert.match(csv[2], /,received,.*,2\.5,0,waiting,,0xbb22,"'=Rent, May"$/, 'labels are quoted and can’t run as formulas');
});

test('is my key exposed: address types are read offline, the lookups are only described', () => {
  assert.equal(classify('bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297').verdict, 'exposed');
  assert.equal(classify('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq').verdict, 'if-spent');
  assert.equal(classify('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa').verdict, 'if-spent');
  assert.equal(classify('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy').type, 'Bitcoin script (3…)');
  assert.equal(classify('0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe').chain, 'ethereum');
  assert.equal(classify(A).verdict, 'safe');
  assert.equal(classify('hello').verdict, 'unknown');
});

test('the miner rule: always, only when idle, only when charging, or either', () => {
  assert.equal(shouldMine({ rule: 'always' }), true);
  assert.equal(shouldMine({ rule: 'idle', quietFor: 1000 }), false);
  assert.equal(shouldMine({ rule: 'idle', quietFor: 3 * 60_000 }), true);
  assert.equal(shouldMine({ rule: 'idle', hidden: true }), true);
  assert.equal(shouldMine({ rule: 'charging', charging: false }), false);
  assert.equal(shouldMine({ rule: 'charging', charging: null }), true, 'unknown counts as plugged in');
  assert.equal(shouldMine({ rule: 'either', charging: false, quietFor: 0 }), false);
  assert.equal(shouldMine({ rule: 'either', charging: true }), true);
  assert.equal(timeToBlock(1000, 50), 20);
  assert.equal(timeToBlock(1000, 0), null);
});

test('recovery: a backup address and waiting time, signed with both keys (needs chain support to send)', () => {
  const keys = keysFor(ZERO), me = keysAddress(keys);
  const r = prepareRecovery({ keys, address: me, backup: B, days: 365, network: 'nostra-test', nonce: 3 });
  assert.equal(r.days, 365);
  assert.ok(checkRecovery(r, keys));
  assert.ok(!checkRecovery({ ...r, message: r.message.replace(/.$/, c => (c === '0' ? '1' : '0')) }, keys), 'a changed request fails');
  assert.throws(() => prepareRecovery({ keys, address: me, backup: me, days: 365, network: 'n', nonce: 0 }), /different/);
  assert.throws(() => prepareRecovery({ keys, address: me, backup: B, days: 7, network: 'n', nonce: 0 }), /waiting/);
  assert.throws(() => prepareRecovery({ keys, address: me, backup: `0x${'ab'.repeat(20)}`, days: 365, network: 'n', nonce: 0 }), /Ethereum/);
});

async function app(args) {
  const port = 4500 + Math.floor(Math.random() * 60);
  const child = spawn(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--port', String(port), '--node', 'http://127.0.0.1:1', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { child.stdout.on('data', d => String(d).includes('http://') && resolve()); child.once('exit', reject); setTimeout(reject, 10_000); });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

test('website mode: strict CSP, an import map with the hash of every script, and an installable offline shell', { timeout: 30_000 }, async () => {
  const { base, stop } = await app(['--web']);
  try {
    const r = await fetch(`${base}/`), html = await r.text(), csp = r.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+'/);
    assert.match(csp, /style-src 'self'( 'sha256-[A-Za-z0-9+/=]+')*;/); assert.doesNotMatch(csp, /'unsafe-inline'; style-src-attr|style-src 'self'[^;]*'unsafe-inline'/);
    for (const [, body] of html.matchAll(/<style>([\s\S]*?)<\/style>/g)) assert.ok(csp.includes(`'sha256-${createHash('sha256').update(body).digest('base64')}'`), 'the first-paint loader style is allowed by its hash');
    assert.match(csp, /connect-src 'self'/); assert.doesNotMatch(csp, /https?:/, 'nothing from outside');
    const body = /<script type="importmap">(.*?)<\/script>/.exec(html)[1];
    assert.equal(`'sha256-${createHash('sha256').update(body).digest('base64')}'`, /script-src 'self' ('sha256-[^']+')/.exec(csp)[1], 'the CSP allows exactly this import map');
    const map = JSON.parse(body).integrity;
    const sum = file => `sha384-${createHash('sha384').update(readFileSync(file)).digest('base64')}`;
    assert.equal(map['/ui/js/app.js'], sum(path.join(APP, 'ui/js/app.js')));
    assert.equal(map['/core/vault.js'], sum(path.join(APP, 'core/vault.js')));
    assert.ok(map['/chain/payment.js'] && map['/clavis/vendor/post-quantum/ml-dsa.js']);
    assert.match(html, /<script type="module" src="ui\/js\/app.js" integrity="sha384-/);
    assert.match(html, /<link rel="stylesheet" href="ui\/style.css" integrity="sha384-/);
    assert.match(html, /<link rel="manifest"/);
    const manifest = await (await fetch(`${base}/manifest.webmanifest`)).json();
    assert.equal(manifest.display, 'standalone');
    assert.ok(manifest.icons.some(i => i.sizes === '512x512'));
    assert.equal((await fetch(`${base}/sw.js`)).status, 200);
    assert.equal((await fetch(`${base}/ui/icon-512.png`)).status, 200);
  } finally { stop(); }
});

test('desktop mode: data files for the book and labels, watch-only wallets, and no service worker', { timeout: 30_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'data-'));
  const { base, stop } = await app(['--data', data]);
  try {
    const page = await (await fetch(`${base}/`)).text(), token = await signIn(base, data);
    assert.doesNotMatch(page, /importmap/);
    assert.doesNotMatch(page, /data-token/);
    const local = (p, method = 'GET', body) => fetch(`${base}/local/${p}`, { method, headers: { 'x-nostra-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    assert.equal(await (await local('data/book')).json(), null);
    assert.equal((await local('data/book', 'PUT', { value: [{ name: 'Alice', address: A }] })).status, 200);
    assert.deepEqual(await (await local('data/book')).json(), [{ name: 'Alice', address: A }]);
    assert.equal((await local('data/secrets', 'PUT', { value: 1 })).status, 404, 'only known names');
    assert.equal((await fetch(`${base}/local/data/book`)).status, 403, 'no token, no answer');
    assert.equal((await local('vault', 'PUT', { type: 'nostra-watch', version: 1, address: A })).status, 200, 'watch-only is accepted');
    const real = { type: 'nostra-wallet', version: 2, address: B, data: 'aa', kdf: {}, cipher: {} };
    assert.equal((await local('vault', 'PUT', real)).status, 200, 'a real wallet may replace a watched address');
    assert.equal((await local('vault', 'PUT', { type: 'nostra-watch', version: 1, address: A })).status, 409, 'but a watched address won’t replace a real wallet');
    assert.equal((await fetch(`${base}/sw.js`)).status, 404);
    const s = await (await local('settings', 'PUT', { mineWhen: 'idle' })).json();
    assert.equal(s.mineWhen, 'idle');
    assert.equal((await (await local('settings', 'PUT', { mineWhen: 'nope' })).json()).mineWhen, 'always');
  } finally { stop(); rmSync(data, { recursive: true, force: true }); }
});

test('desktop networks: one network per run, its own folder, a closed mainnet refused, the choice kept for next time', { timeout: 40_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'nets-'));
  try {
    // A network with no first block in the list doesn't start: nothing can be signed for it.
    if (!MAIN_OPEN) {
      const closed = spawnSync(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--network', 'mainnet', '--data', data], { encoding: 'utf8', timeout: 10_000 });
      assert.equal(closed.status, 1);
      assert.match(closed.stderr, /The mainnet isn’t open yet/);
    }
    assert.equal(spawnSync(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--network', 'nope', '--data', data], { encoding: 'utf8', timeout: 10_000 }).status, 1);
    // The rehearsal keeps its files in a folder of its own; the testnet stays in the app folder itself. A testnet
    // wallet already here (one that changed keys there: generation 1) is never seen by the rehearsal run.
    writeFileSync(path.join(data, 'wallet.json'), JSON.stringify({ type: 'nostra-wallet', version: 2, address: B, network: 'nostra-testnet-1', data: 'aa', kdf: {}, cipher: {} }));
    const { base, stop } = await app(['--data', data, '--network', 'rehearsal']);
    try {
      const token = await signIn(base, data);
      const local = (p, method = 'GET', body) => fetch(`${base}/local/${p}`, { method, headers: { 'x-nostra-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      const hello = await (await local('hello')).json();
      assert.equal(hello.network, 'rehearsal');
      assert.equal(hello.data, path.join(data, 'rehearsal'));
      assert.deepEqual(hello.networks.map(n => n.id).sort(), MAIN_OPEN ? ['mainnet', 'rehearsal', 'testnet'] : ['rehearsal', 'testnet'], 'a closed mainnet is not offered');
      assert.equal(await (await local('vault')).json(), null, 'the testnet’s wallet file is not the rehearsal’s');
      assert.equal((await local('vault', 'PUT', { type: 'nostra-watch', version: 1, address: A })).status, 200);
      assert.ok(existsSync(path.join(data, 'rehearsal', 'wallet.json')), 'the wallet file is the rehearsal’s');
      assert.equal(JSON.parse(readFileSync(path.join(data, 'wallet.json'), 'utf8')).address, B, 'and the testnet’s is untouched');
      assert.equal(readFileSync(path.join(data, 'network.txt'), 'utf8').trim(), 'rehearsal', '--network is remembered');
      assert.equal((await local('network', 'PUT', { id: 'mainnet' })).status, MAIN_OPEN ? 200 : 400, 'a closed network can’t be chosen; an open one can');
      assert.equal((await local('network', 'PUT', { id: 'testnet' })).status, 200);
      assert.equal(readFileSync(path.join(data, 'network.txt'), 'utf8').trim(), 'testnet', 'the next start opens on the testnet');
      assert.equal((await fetch(`${base}/local/network`, { method: 'PUT', body: '{"id":"rehearsal"}' })).status, 403, 'no token, no change');
    } finally { stop(); }
    // Started plainly, it opens on the testnet chosen above, and the rehearsal isn't offered (only behind --network).
    const plain = await app(['--data', data]);
    try {
      const token = await signIn(plain.base, data);
      const local = (p, method = 'GET', body) => fetch(`${plain.base}/local/${p}`, { method, headers: { 'x-nostra-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      const hello = await (await local('hello')).json();
      assert.equal(hello.network, 'testnet');
      assert.deepEqual(hello.networks.map(n => n.id).sort(), MAIN_OPEN ? ['mainnet', 'testnet'] : ['testnet'], 'no choice while only the testnet is open');
      assert.equal((await local('network', 'PUT', { id: 'rehearsal' })).status, 400);
    } finally { plain.stop(); }
  } finally { rmSync(data, { recursive: true, force: true }); }
});

test('the network switch and "Copy the 24 words" are on the screens, with a closed network greyed out and no date', () => {
  const read = f => readFileSync(path.join(APP, f), 'utf8');
  const state = read('ui/js/state.js'), start = read('ui/js/screens/start.js'), settings = read('ui/js/screens/settings.js');
  assert.match(state, /export function netSwitch\(/);
  assert.match(state, /disabled>\$\{esc\(n\.label\)\}<small>opens next week<\/small>/, 'a network not open yet shows greyed out, "opens next week"');
  assert.doesNotMatch(state + start + settings, /opens (on )?(Mon|Sun|Sat|Fri|\d|\w+ \d)|December|14 Dec/, 'never a date');
  assert.match(start, /netSwitch\('netline'\)/, 'on the start screen');
  assert.match(settings, /netSwitch\('netpick'\)/, 'in Settings');
  assert.match(start, /Copy the 24 words/);
  assert.match(start, /Paste them only into your own safe place/);
  assert.match(start, /clearClipboard\(60\)/, 'the clipboard is emptied after 60 seconds, if the browser allows it');
  assert.doesNotMatch(start, /There is no "Copy words"/);
});

