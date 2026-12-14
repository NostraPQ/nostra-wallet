// Tests for the wallet's list of networks (core/networks.js) and for what keeps a wallet file on its own network.
// Run from the project folder: node --test wallet/app/test/
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NETWORKS as CHAIN } from '../../../chain/rules.js';
import { checkSignatures, decodePayment, keysAddress, signPayment } from '../../../chain/payment.js';
import { openVault as openInTerminal } from '../../../chain/vault.js';
import { addressFor, keysFor } from '../core/phrase.js';
import { checkKeyChange, prepareKeyChange } from '../core/keychange.js';
import { lockVault, openVault, readVault } from '../core/vault.js';
import { DEFAULT_NETWORK, NETWORKS, startNetwork, coinWord, fileNetwork, fileProblem, finalAt, hasFaucet, networkNamed, offered, readNetwork, realCoins, signingNetwork, webApi, webChoices } from '../core/networks.js';

const FAST = { N: 2 ** 14, r: 8, p: 1 };
const { testnet, mainnet, rehearsal, local, instant } = NETWORKS;
const says = (network, extra = {}) => ({ network: network.name, genesis: network.genesis, height: 10, ...extra }); // what a node's status says
const OTHER = 'ab'.repeat(32); // some other first block

// The node's code for mainnet: the folder start.mjs names (MAINNET_CHAIN, the
// 1.0.0 release). In a copy without it these checks are skipped.
const MAINNET_CHAIN = readFileSync(fileURLToPath(new URL('../start.mjs', import.meta.url)), 'utf8').match(/^const MAINNET_CHAIN = '([^']+)';/m)?.[1];
const MAINNET_RULES = [MAINNET_CHAIN].filter(Boolean).map(f => fileURLToPath(new URL(`../../../${f}/rules.js`, import.meta.url))).find(existsSync);
// These tests hold with the mainnet open or closed in the list.
const MAIN_OPEN = Boolean(NETWORKS.mainnet.genesis && !NETWORKS.mainnet.hidden);
const rulesOfMainnet = MAINNET_RULES ? await import(MAINNET_RULES) : null;

test('the wallet’s testnet and practice networks are the node’s own, value for value', () => {
  for (const id of ['testnet', 'local', 'instant']) {
    const mine = NETWORKS[id], theirs = CHAIN[id];
    assert.equal(mine.name, theirs.name, id);
    assert.equal(mine.genesis, theirs.genesis, id);
    assert.equal(mine.blockSeconds, theirs.blockSeconds, id);
    assert.equal(mine.port, theirs.port, id);
    assert.equal(mine.api, theirs.api, id);
  }
  assert.equal(DEFAULT_NETWORK, 'testnet');
});

test('mainnet’s values are the ones in its node’s code', { skip: !rulesOfMainnet && 'the mainnet node folder is not in this copy' }, () => {
  const made = rulesOfMainnet.mainnetLike('Nostra', 'nostra-mainnet-1', 1);
  assert.equal(mainnet.name, made.name);
  assert.equal(mainnet.title, made.title);
  assert.equal(mainnet.blockSeconds, made.blockSeconds);
  assert.equal(mainnet.port, made.port);
  assert.equal(mainnet.api, made.api);
  const open = rulesOfMainnet.NETWORKS.mainnet;
  if (open) assert.equal(mainnet.genesis, open.genesis, `the mainnet's first block in ${MAINNET_CHAIN} must be the one in core/networks.js`);
  else assert.equal(mainnet.genesis, null, 'mainnet has no first block yet, so the wallet must not name one');
  assert.equal(MAIN_OPEN, Boolean(open), 'the wallet opens the mainnet exactly when its node code does');
  const theirs = rulesOfMainnet.NETWORKS.rehearsal;
  assert.equal(rehearsal.name, theirs.name);
  assert.equal(rehearsal.genesis, theirs.genesis);
  assert.equal(rehearsal.port, theirs.port);
  assert.equal(rehearsal.api, theirs.api);
});

test('no two networks share a name or a first block', () => {
  const all = Object.values(NETWORKS);
  assert.equal(new Set(all.map(n => n.name)).size, all.length);
  const ids = all.map(n => n.genesis).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  for (const [id, n] of Object.entries(NETWORKS)) { assert.equal(n.id, id); assert.equal(networkNamed(n.name), n); }
  assert.equal(networkNamed('nostra-something-else'), null);
});

test('mainnet is hidden until it opens: then offered next to the testnet; never a faucet', () => {
  assert.equal(mainnet.hidden, !MAIN_OPEN);
  assert.equal(mainnet.kind, 'main');
  assert.equal(mainnet.faucet, false);
  assert.deepEqual(offered().map(n => n.id), MAIN_OPEN ? ['testnet', 'mainnet'] : ['testnet']);
  assert.equal(hasFaucet(mainnet, { faucet: true }), false, 'a node that offers a faucet doesn’t make one on mainnet');
  assert.equal(hasFaucet(rehearsal, { faucet: true }), false);
  assert.equal(hasFaucet(testnet, { faucet: true }), true);
  assert.equal(hasFaucet(testnet, { faucet: false }), false);
  assert.equal(hasFaucet(null, { faucet: true }), false);
});

test('mainnet’s rules in the wallet: real N, final at 100, no faucet, no season; the rehearsal acts the same with test coins', () => {
  assert.equal(finalAt(mainnet), 100);
  assert.equal(finalAt(rehearsal), 100, 'the rehearsal tries mainnet’s rules, so it waits as long');
  assert.equal(finalAt(testnet), 7);
  assert.equal(finalAt(null), 7, 'before the network is known: the default network’s number');
  for (const n of [mainnet, rehearsal]) { assert.equal(n.faucet, false); assert.equal(n.season, false); }
  assert.equal(testnet.season, true);
  assert.equal(realCoins(mainnet), true);
  for (const n of [testnet, rehearsal, local, instant, null]) assert.equal(realCoins(n), false);
  assert.equal(coinWord(mainnet), 'N');
  assert.equal(coinWord(testnet), 'testnet N');
  assert.equal(coinWord(rehearsal), 'rehearsal N');
  assert.equal(mainnet.cli, '', 'the mainnet release’s nostra command joins mainnet by itself');
  assert.equal(rehearsal.cli, '--network rehearsal');
  // closed: no first block and no node until the start; the explorer address is set but the entry stays hidden.
  // open: its first block, its public node, and the testnet's explorer on its own host.
  assert.equal(mainnet.explorer, 'https://explorer.nostra.sh');
  if (MAIN_OPEN) {
    assert.match(mainnet.genesis, /^[0-9a-f]{64}$/);
    assert.equal(mainnet.node, 'https://explorer.nostra.sh');
    assert.equal(testnet.explorer, 'https://testnet.nostra.sh', 'the testnet explorer moved with the mainnet start');
  } else {
    assert.equal(mainnet.genesis, null);
    assert.equal(mainnet.node, '');
    assert.equal(testnet.explorer, 'https://explorer.nostra.sh');
  }
  assert.equal(offered().some(n => n.kind === 'main'), MAIN_OPEN);
});

test('the web wallet asks its own /api until a second network is open; the API hosts are the agreed ones', () => {
  assert.equal(testnet.web, 'https://testnet.nostra.sh/api');
  assert.equal(mainnet.web, 'https://explorer.nostra.sh/api');
  if (MAIN_OPEN) {
    assert.deepEqual(webChoices().map(n => n.id), ['testnet', 'mainnet']);
    assert.equal(webApi(''), 'https://explorer.nostra.sh/api', 'nothing picked: the mainnet');
    assert.equal(webApi('testnet'), 'https://testnet.nostra.sh/api');
    assert.equal(webApi('mainnet'), 'https://explorer.nostra.sh/api');
    assert.equal(webApi('nostra-something'), 'https://explorer.nostra.sh/api');
    return;
  }
  assert.deepEqual(webChoices().map(n => n.id), ['testnet'], 'only the testnet is open, so no choice is shown');
  assert.equal(webApi(''), '/api');
  assert.equal(webApi('testnet'), '/api', 'with one network open, the site’s own node, even if the switch saved a pick');
  assert.equal(webApi('mainnet'), '/api', 'a closed network is never asked');
  assert.equal(webApi('nostra-something'), '/api');
});

test('a node’s status is read against the list: right network, wrong first block, unknown, closed', () => {
  assert.deepEqual(readNetwork(says(testnet)), { network: testnet, problem: '', text: '' });
  assert.equal(readNetwork(says(local)).network, local);
  // an older node that doesn't say its first block is taken by its name; what the wallet signs still names the real one
  assert.equal(readNetwork({ network: testnet.name }).problem, '');

  const fake = readNetwork(says(testnet, { genesis: OTHER }));
  assert.equal(fake.problem, 'genesis');
  assert.equal(fake.network, testnet);
  assert.match(fake.text, /first block/);

  const unknown = readNetwork({ network: 'nostra-something-else', genesis: OTHER });
  assert.equal(unknown.problem, 'unknown');
  assert.equal(unknown.network, null);
  assert.match(unknown.text, /nostra-something-else/);

  if (!mainnet.genesis) {
    const closed = readNetwork({ network: mainnet.name, genesis: OTHER });
    assert.equal(closed.problem, 'closed');
    assert.match(closed.text, /this version/);
  }
  assert.deepEqual(readNetwork(null), { network: null, problem: 'none', text: '' });
  // text from a node never reaches the page as anything but a short name
  assert.doesNotMatch(readNetwork({ network: '<img src=x onerror=1>'.repeat(20) }).text, /<img/);
});

test('a wallet file names its network, and files from before count as testnet files', async () => {
  const address = `0x${'11'.repeat(32)}`, secret = { kind: 'phrase', entropy: new Uint8Array(32), generation: 0 };
  const tagged = await lockVault({ address, secret, password: 'correct horse battery', params: FAST, network: rehearsal.name });
  assert.equal(tagged.network, rehearsal.name);
  assert.equal(readVault(JSON.stringify(tagged)).network, rehearsal.name);
  assert.equal(fileNetwork(tagged), rehearsal.name);
  assert.equal((await openVault(tagged, 'correct horse battery')).kind, 'phrase');
  // the terminal wallet reads the same file: the network line doesn't change how the file is locked
  assert.equal((await openInTerminal(tagged, 'correct horse battery')).kind, 'phrase');

  const old = await lockVault({ address, secret, password: 'correct horse battery', params: FAST });
  assert.equal('network' in old, false);
  assert.equal(fileNetwork(old), testnet.name);
  assert.equal(fileNetwork(old, local.name), local.name, 'an old file keeps the network this device first used it on');
  assert.equal(fileNetwork({ type: 'nostra-watch', version: 1, address, network: testnet.name }), testnet.name);

  for (const bad of [5, '', 'x'.repeat(65), 'nostra testnet', '<b>']) {
    assert.throws(() => readVault({ ...tagged, network: bad }), /network/, String(bad));
  }
  await assert.rejects(lockVault({ address, secret, password: 'correct horse battery', params: FAST, network: 'not a name' }), /network/);
});

test('a wallet file can’t be used on another network, and the warning names both', async () => {
  const file = { type: 'nostra-wallet', version: 2, address: `0x${'11'.repeat(32)}`, network: testnet.name };
  assert.equal(fileProblem(file, testnet), '');
  const wrong = fileProblem(file, rehearsal);
  assert.match(wrong, /Nostra testnet/);
  assert.match(wrong, /Nostra mainnet rehearsal/);
  assert.match(wrong, /24 words/);
  assert.match(fileProblem(file, mainnet), /Nostra testnet/);
  // A file with no network line (the command-line wallet's, or this wallet's from before files named their network):
  // made from 24 words, it works on any network. Before it is unlocked its kind isn't known: let through.
  const old = { type: 'nostra-wallet', version: 2, address: file.address };
  for (const on of [testnet, rehearsal, mainnet, local]) {
    assert.equal(fileProblem(old, on), '', on.id);
    assert.equal(fileProblem(old, on, '', 'phrase'), '', on.id);
  }
  assert.deepEqual(signingNetwork(old, says(rehearsal), '', 'phrase'), { name: rehearsal.name, genesis: rehearsal.genesis });
  // One that holds keys without words (from before 0.3.1) stays on the testnet, or where this device first used it.
  assert.equal(fileProblem(old, testnet, '', 'keys'), '');
  assert.match(fileProblem(old, rehearsal, '', 'keys'), /keys without 24 words[\s\S]*the Nostra testnet only[\s\S]*make a 24-word wallet/);
  assert.throws(() => signingNetwork(old, says(rehearsal), '', 'keys'), /keys without 24 words[\s\S]*Nothing was signed/);
  assert.equal(fileProblem(old, local, local.name, 'keys'), '');
  assert.notEqual(fileProblem(old, testnet, local.name, 'keys'), '');
  // An old backup (version 1, keys only) is no wallet file of this kind: still the testnet's.
  assert.notEqual(fileProblem({ type: 'nostra-backup', version: 1 }, rehearsal), '');
  // a file for a network this version doesn't know
  assert.match(fileProblem({ ...file, network: 'nostra-later-9' }, testnet), /nostra-later-9/);
  assert.equal(fileProblem(null, testnet), '');
});

test('the wallet signs only for its file’s own network, with the list’s name and first block', () => {
  const file = { type: 'nostra-wallet', version: 2, address: `0x${'11'.repeat(32)}`, network: testnet.name };
  assert.deepEqual(signingNetwork(file, says(testnet)), { name: testnet.name, genesis: testnet.genesis });
  assert.throws(() => signingNetwork(file, says(rehearsal)), /Nothing was signed/);
  assert.throws(() => signingNetwork(file, says(testnet, { genesis: OTHER })), /Nothing was signed/);
  assert.throws(() => signingNetwork(file, { network: 'nostra-something-else' }), /Nothing was signed/);
  assert.throws(() => signingNetwork(file, { network: mainnet.name, genesis: OTHER }), /Nothing was signed/);
  assert.throws(() => signingNetwork(file, null), /Nothing was signed/);
  assert.throws(() => signingNetwork({ ...file, network: rehearsal.name }, says(testnet)), /Nothing was signed/);
  // the node can't choose what is signed: a status with extra or odd fields changes nothing
  assert.deepEqual(signingNetwork(file, { ...says(testnet), name: 'nostra-mainnet-1' }), { name: testnet.name, genesis: testnet.genesis });
  try { signingNetwork(file, says(rehearsal)); } catch (error) { assert.equal(error.final, true); }
});

test('a signature made for one network is worth nothing on another, also one with the same name', () => {
  const keys = keysFor(new Uint8Array(32), 0, 0), to = `0x${'22'.repeat(32)}`;
  const file = { type: 'nostra-wallet', version: 2, address: keysAddress(keys), network: testnet.name };
  const on = signingNetwork(file, says(testnet));
  const payment = decodePayment(signPayment(keys, { to, amount: 5n, fee: 1n, nonce: 1n }, on), on);
  assert.equal(checkSignatures(payment, on), true);
  assert.equal(checkSignatures(payment, { name: testnet.name }), true, 'the node, which knows the testnet by name, agrees');
  assert.equal(checkSignatures(payment, { name: rehearsal.name, genesis: rehearsal.genesis }), false);
  assert.equal(checkSignatures(payment, { name: instant.name, genesis: instant.genesis }), false);
  assert.equal(checkSignatures(payment, { name: testnet.name, genesis: OTHER }), false, 'same name, another first block');
  assert.equal(checkSignatures(payment, { name: mainnet.name, genesis: testnet.genesis }), false, 'same first block, another name');
});

// Key changes are per network: the same 24 words have one address everywhere, but each network's chain
// counts its own key changes, so each network's wallet file keeps its own key generation. The rehearsal runs the
// mainnet's rules and stands in for the mainnet here, which is closed in this version.
test('keys changed on the testnet stay on the testnet: each network’s file keeps its own key generation', async () => {
  const words = new Uint8Array(32).fill(7), address = addressFor(words), password = 'practice-only-1234';
  const net = n => ({ name: n.name, genesis: n.genesis });
  // On the testnet the wallet changes keys: signed by generation 0, it moves the address to generation 1.
  const change = prepareKeyChange({ entropy: words, generation: 0, address, network: net(testnet), nonce: 0n });
  assert.ok(checkKeyChange(change, keysFor(words, 0)));
  assert.equal(change.to, 1);
  const onTestnet = await lockVault({ address, secret: { kind: 'phrase', entropy: words, generation: 1 }, password, params: FAST, network: testnet.name });
  assert.equal((await openVault(onTestnet, password)).generation, 1);
  // That file won't sign on the other network at all: the wallet asks for the words instead.
  assert.throws(() => signingNetwork(onTestnet, says(rehearsal)), /24 words[\s\S]*Nothing was signed/);
  // Restored from the same words there, the file starts at generation 0, the number that chain has for the address.
  const there = await lockVault({ address, secret: { kind: 'phrase', entropy: words, generation: 0 }, password, params: FAST, network: rehearsal.name });
  const opened = await openVault(there, password);
  assert.equal(opened.generation, 0);
  assert.deepEqual(signingNetwork(there, says(rehearsal)), net(rehearsal));
  const pay = { to: `0x${'22'.repeat(32)}`, amount: 5n, fee: 100000n, nonce: 0n };
  const signed = decodePayment(signPayment(keysFor(opened.entropy, opened.generation), pay, net(rehearsal)), net(rehearsal));
  assert.equal(signed.from, address, 'signed by the keys of generation 0: the payment comes from the same address');
  assert.ok(checkSignatures(signed, net(rehearsal)));
  if (rulesOfMainnet) {
    const nextPayment = await import(new URL('payment.js', `file://${MAINNET_RULES}`).href);
    assert.ok(nextPayment.checkSignatures(nextPayment.decodePayment(signPayment(keysFor(words, 0), pay, net(rehearsal)), net(rehearsal)), net(rehearsal)), 'the mainnet node code accepts it');
  }
  // Had the testnet's generation followed the words over, the payment would come from another address.
  assert.notEqual(decodePayment(signPayment(keysFor(words, 1), pay, net(rehearsal)), net(rehearsal)).from, address);
  // And back on the testnet, its own file still signs with generation 1, for the address the chain moved there.
  assert.deepEqual(signingNetwork(onTestnet, says(testnet)), net(testnet));
  assert.throws(() => signingNetwork(there, says(testnet)), /Nothing was signed/);
});

// The lowest fee for each 1,000 bytes comes from each network's own entry: 0.001 on the mainnet's rules (the rehearsal
// and the mainnet), 0.0001 elsewhere, the same as the chain's.
test('each network’s lowest fee is the chain’s, and a node can’t go below it or above ten times it', { skip: !rulesOfMainnet && 'the mainnet node folder is not in this copy' }, async () => {
  const { nodePerKB } = await import('../core/fees.js');
  assert.equal(NETWORKS.rehearsal.feePerKB, rulesOfMainnet.feePerKBOf(rulesOfMainnet.NETWORKS.rehearsal));
  assert.equal(NETWORKS.testnet.feePerKB, rulesOfMainnet.feePerKBOf(rulesOfMainnet.NETWORKS.testnet));
  assert.equal(NETWORKS.mainnet.feePerKB, rulesOfMainnet.MAINNET_FEE_PER_KB);
  assert.equal(NETWORKS.mainnet.feePerKB, 100_000n);
  for (const n of ['testnet', 'local', 'instant']) assert.equal(NETWORKS[n].feePerKB, CHAIN[n] ? rulesOfMainnet.FEE_PER_KB : 10_000n, n);
  const main = NETWORKS.mainnet.feePerKB;
  assert.equal(nodePerKB(undefined, main), main);
  assert.equal(nodePerKB('10000', main), main, 'a testnet price is too low on mainnet rules');
  assert.equal(nodePerKB('99999999', main), main * 10n);
  assert.equal(nodePerKB('20000'), 20_000n);
});

// Once the mainnet is open, a wallet that no one has pointed elsewhere starts on it: the desktop app with no network
// chosen, and the web wallet with none picked. Before that, everything stays on the testnet, as today.
test('with nothing chosen, the wallet starts on the testnet today and on the mainnet once it is open', () => {
  assert.equal(startNetwork(), MAIN_OPEN ? 'mainnet' : 'testnet');
  if (!MAIN_OPEN) {
    assert.equal(webApi(''), '/api');
    assert.equal(webApi('mainnet'), '/api', 'a closed network can’t be picked');
  }
  const open = { ...NETWORKS, mainnet: { ...NETWORKS.mainnet, genesis: 'ab'.repeat(32), hidden: false } };
  assert.equal(startNetwork(open), 'mainnet');
  assert.equal(webApi('', open), NETWORKS.mainnet.web);
  assert.equal(webApi(undefined, open), 'https://explorer.nostra.sh/api');
  assert.equal(webApi('testnet', open), NETWORKS.testnet.web);
  assert.equal(webApi('mainnet', open), NETWORKS.mainnet.web);
  assert.equal(webApi('rehearsal', open), NETWORKS.mainnet.web, 'the rehearsal can’t be picked on the web: the start network');
  assert.equal(startNetwork({ ...open, mainnet: { ...open.mainnet, hidden: true } }), 'testnet');
  // In a sentence the mainnet is "the Nostra mainnet" (its title is "Nostra" alone).
  const testFile = { type: 'nostra-wallet', version: 2, network: NETWORKS.testnet.name };
  assert.match(fileProblem(testFile, open.mainnet), /^This wallet file is for the Nostra testnet\. This node is on the Nostra mainnet\. /);
  assert.match(fileProblem({ ...testFile, network: NETWORKS.mainnet.name }, NETWORKS.testnet), /^This wallet file is for the Nostra mainnet\. /);
});

// The desktop app's mainnet node runs from the folder start.mjs names. Every relative import in it must find its file
// in this project (the release's vendor imports point at clavis/vendor/).
test('the mainnet node folder loads: every import in it finds its file', { skip: !MAINNET_RULES && 'no mainnet node folder in this copy' }, async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const dir = path.dirname(MAINNET_RULES), missing = [];
  const walk = d => { for (const n of readdirSync(d)) { const f = path.join(d, n); if (n === 'test' || n === 'data' || n === 'node_modules') continue; if (statSync(f).isDirectory()) walk(f); else if (n.endsWith('.js')) {
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) if (!existsSync(path.resolve(path.dirname(f), m[1]))) missing.push(`${path.relative(dir, f)} -> ${m[1]}`);
  } } };
  walk(dir);
  assert.deepEqual(missing, []);
});


test('Fast is three times the lowest fee, or ten when more than 200 payments wait, and its label says which', async () => {
  const { fastTimes, feeOptions } = await import('../core/fees.js');
  assert.equal(fastTimes(0), 3n);
  assert.equal(fastTimes(201), 10n);
  assert.equal(feeOptions(1000n, 201).fast, 1000n * fastTimes(201));
  const { readFile } = await import('node:fs/promises');
  const screen = await readFile(new URL('../ui/js/screens/wallet.js', import.meta.url), 'utf8');
  assert.ok(!screen.includes('×3 for a faster slot'), 'no fixed ×3 in the fee line');
  assert.ok(screen.includes('×${fastTimes('), 'the fee line names the multiplier Fast uses');
});
