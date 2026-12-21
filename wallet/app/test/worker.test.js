// Tests for the key worker (ui/js/keys-worker.js), the part of the wallet that holds the keys and signs.
// Run from the project folder: node --test wallet/app/test/
// The worker asks for the chain's code at /chain/…, as the page serves it; here those paths lead to the chain folder.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = path.resolve(import.meta.dirname, '..'), CHAIN = pathToFileURL(path.resolve(APP, '..', '..', 'chain')).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, next) { return next(s.startsWith('/chain/') ? ${JSON.stringify(CHAIN)} + s.slice(6) : s, c); }`)}`);
const { decodePayment } = await import('../../../chain/payment.js');
const { NETWORKS } = await import('../core/networks.js');
const { addressFor, keysFor } = await import('../core/phrase.js');
const { checkKeyChange, keyChangeFee } = await import('../core/keychange.js');
const { lockVault } = await import('../core/vault.js');
const FAST = { N: 2 ** 14, r: 8, p: 1 };

// The worker's side of the page's messages: a job goes in, its answer (or its error) comes back.
const answers = new Map();
let n = 0;
globalThis.onmessage = null;
globalThis.postMessage = ({ id, answer, error }) => { const done = answers.get(id); answers.delete(id); done(error, answer); };
await import('../ui/js/keys-worker.js');
const send = (job, args) => new Promise((resolve, reject) => { const id = ++n; answers.set(id, (e, a) => (e ? reject(new Error(e)) : resolve(a))); globalThis.onmessage({ data: { id, job, args } }); });
// The page sends the network the person saw when they confirmed. Here it is the same one, unless a test says otherwise.
const ask = (job, args) => send(job, ['sign', 'keyChange', 'recovery'].includes(job) && !('confirmed' in args) ? { ...args, confirmed: args.network } : args);

const PHRASE = `${'abandon '.repeat(23)}art`, ENTROPY = new Uint8Array(32), ADDRESS = addressFor(ENTROPY);
const { rehearsal } = NETWORKS, ON = { name: rehearsal.name, genesis: rehearsal.genesis };
const H = 100; // the node's newest block, as the page passes it
const pay = (extra = {}) => ({ to: `0x${'22'.repeat(32)}`, amount: '5', fee: '100000', nonce: '0', ...extra });

// Key changes are per network (the command-line wallet's rule from 1.0.0): the wallet signs with the key
// generation the network's chain has for the account, asked just before signing, never the number kept in the file.
test('the worker signs with the network’s key generation, not the one in the wallet file', { timeout: 60_000 }, async () => {
  // A file that remembers generation 1 (keys changed somewhere), on a network whose chain still has generation 0.
  const made = await ask('restore', { phrase: PHRASE, password: 'practice-only-1234', generation: 1, network: rehearsal.name });
  assert.equal(made.address, ADDRESS);
  await assert.rejects(ask('sign', { height: H, payment: pay(), network: rehearsal.name }), /count of key changes[\s\S]*Nothing was signed/, 'no count from the chain, no signature');

  const first = decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0 })).hex, 'hex'), ON);
  assert.equal(first.from, ADDRESS, 'generation 0: the full form, from the keys of the address itself');
  assert.equal(Buffer.from(first.latticeKey).toString('hex'), Buffer.from(keysFor(ENTROPY, 0).lattice.publicKey).toString('hex'));

  // Where the chain has generation 1, the same file signs with generation 1, naming the address (the short form).
  const later = decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay({ from: ADDRESS }), network: rehearsal.name, generation: 1 })).hex, 'hex'), ON);
  assert.equal(later.from, ADDRESS);
  assert.equal((await ask('publicKeys', { generation: 1 })).lattice, Buffer.from(keysFor(ENTROPY, 1).lattice.publicKey).toString('hex'));

  // A key change starts from the chain's generation too: here 0 → 1, signed by generation 0's keys.
  const change = await ask('keyChange', { height: H, network: rehearsal.name, nonce: '1', generation: 0, keysStored: false });
  assert.deepEqual([change.from, change.to], [0, 1]);
  assert.ok(checkKeyChange(change, keysFor(ENTROPY, 0)));
  assert.equal((await ask('keyChange', { height: H, network: rehearsal.name, nonce: '2', generation: 1, keysStored: true })).to, 2);

  // Other accounts never change keys in this wallet: a count above 0 for one is refused.
  await ask('useAccount', { index: 1 });
  await assert.rejects(ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 1 }), /changed its keys elsewhere/);
  // And nothing is signed for a network the file isn't for.
  // made while on the rehearsal, it signs on the testnet too: one wallet, every network
  assert.ok((await ask('useAccount', { index: 0 })).address);
  assert.ok((await ask('sign', { height: H, payment: pay(), network: NETWORKS.testnet.name, generation: 0 })).hex);
  await ask('wipe');
});

// A file with no network line: made from 24 words, it opens and signs on any network; holding keys
// without words (from before 0.3.1), it stays on the testnet.
test('an old web testnet file opens on the rehearsal with its own address; a keys-only one stays on the testnet', { timeout: 60_000 }, async () => {
  const password = 'practice-only-1234';
  const old = await lockVault({ address: ADDRESS, secret: { kind: 'phrase', entropy: new Uint8Array(32), generation: 0 }, password, params: FAST });
  assert.equal('network' in old, false);
  const opened = await ask('open', { vault: old, password });
  assert.equal(opened.address, ADDRESS);
  const there = decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0 })).hex, 'hex'), ON);
  assert.equal(there.from, ADDRESS, 'signed on the rehearsal, from the same address');
  const home = { name: NETWORKS.testnet.name, genesis: NETWORKS.testnet.genesis };
  assert.equal(decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay(), network: home.name, generation: 0 })).hex, 'hex'), home).from, ADDRESS, 'and still on the testnet');
  await ask('wipe');

  const keys = keysFor(new Uint8Array(32).fill(9), 0), { keysAddress } = await import('../../../chain/payment.js');
  const keysOnly = await lockVault({ address: keysAddress(keys), secret: { kind: 'keys', keys }, password, params: FAST });
  assert.equal((await ask('open', { vault: keysOnly, password })).kind, 'keys');
  await assert.rejects(ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0 }), /another network/);
  assert.equal(decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay(), network: home.name, generation: 0 })).hex, 'hex'), home).from, keysAddress(keys));
  await ask('wipe');
});

// A payment or key change always carries a last block. Without the node's newest block it would never expire, so the
// worker signs nothing. A 24-word file whose words don't make its address is refused when opened.
test('no signature without the node’s newest block; a file whose words don’t match its address is refused', { timeout: 60_000 }, async () => {
  const password = 'practice-only-1234';
  await ask('restore', { phrase: PHRASE, password, network: rehearsal.name });
  for (const height of [0, undefined, -1, 'x']) {
    await assert.rejects(ask('sign', { payment: pay(), network: rehearsal.name, generation: 0, height }), /newest block[\s\S]*Nothing was signed/);
    await assert.rejects(ask('keyChange', { network: rehearsal.name, nonce: '1', generation: 0, keysStored: false, height }), /newest block[\s\S]*Nothing was signed/);
  }
  const signed = decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0 })).hex, 'hex'), ON);
  assert.ok(signed.expires > H, 'it expires after the node’s newest block');
  // The key change is priced at the rehearsal's (the mainnet's) rate, ten times the testnet's.
  const change = await ask('keyChange', { height: H, network: rehearsal.name, nonce: '1', generation: 0, keysStored: false });
  assert.equal(change.fee, String(keyChangeFee(false, rehearsal.feePerKB)));
  assert.equal(BigInt(change.fee), keyChangeFee(false, NETWORKS.testnet.feePerKB) * 10n);
  await ask('wipe');

  const other = addressFor(new Uint8Array(32).fill(7));
  const wrong = await lockVault({ address: other, secret: { kind: 'phrase', entropy: new Uint8Array(32), generation: 0 }, password, params: FAST });
  await assert.rejects(ask('open', { vault: wrong, password }), /words don’t match its address/);
  await assert.rejects(ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0 }), /Unlock the wallet first/, 'and nothing stays unlocked');
});

// WALLET-001: after a key change Account I keeps its address. Its keys are a later generation, but the address is the
// fingerprint of its first keys. Switching to Account II and back must not swap in the later keys' fingerprint.
test('WALLET-001: Account I keeps its address after a key change, across a switch to Account II and back', { timeout: 60_000 }, async () => {
  const opened = await ask('restore', { phrase: PHRASE, password: 'practice-only-1234', generation: 1, network: rehearsal.name });
  assert.equal(opened.address, ADDRESS);
  const two = await ask('useAccount', { index: 1 });
  assert.notEqual(two.address, ADDRESS);
  const back = await ask('useAccount', { index: 0 });
  assert.equal(back.address, ADDRESS, 'the original address, not the fingerprint of generation 1');
  // And it signs again at once, with generation 1, naming its own address.
  const p = decodePayment(Buffer.from((await ask('sign', { height: H, payment: pay({ from: ADDRESS }), network: rehearsal.name, generation: 1, signer: ADDRESS })).hex, 'hex'), ON);
  assert.equal(p.from, ADDRESS);
  await ask('wipe');
});

// WALLET-003: the worker signs only for the address the page shows; the desktop file proof is the wallet's own.
test('WALLET-003: nothing is signed for another address than the one on screen; the file proof checks out', { timeout: 60_000 }, async () => {
  await ask('restore', { phrase: PHRASE, password: 'practice-only-1234', network: rehearsal.name });
  const other = `0x${'33'.repeat(32)}`;
  await assert.rejects(ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0, signer: other }), /isn’t the one on screen[\s\S]*Nothing was signed/);
  await assert.rejects(ask('keyChange', { height: H, network: rehearsal.name, nonce: '1', generation: 0, keysStored: false, signer: other }), /isn’t the one on screen/);
  const ok = await ask('sign', { height: H, payment: pay(), network: rehearsal.name, generation: 0, signer: ADDRESS });
  assert.equal(ok.view.from, ADDRESS, 'the worker says who signed');
  const { checkFileProof } = await import('../core/fileproof.js');
  const proof = await ask('fileProof', { data: 'abcd' });
  assert.equal(checkFileProof(proof, ADDRESS, 'abcd'), true);
  assert.equal(checkFileProof(proof, ADDRESS, 'abce'), false, 'tied to the new file');
  assert.equal(checkFileProof(proof, other, 'abcd'), false, 'and to the address');
  assert.equal(Object.keys(proof).sort().join(), 'hash,lattice,signature', 'only public keys and the signature leave');
  await ask('wipe');
});

// One wallet, both networks. The old file names the testnet and remembers a key change from there.
test('one old testnet file pays right on both networks: the testnet with its new keys, the mainnet with its first', { timeout: 60_000 }, async () => {
  const password = 'practice-only-1234', on = id => ({ name: NETWORKS[id].name, genesis: NETWORKS[id].genesis });
  const { checkSignatures } = await import('../../../chain/payment.js');
  const file = await lockVault({ address: ADDRESS, secret: { kind: 'phrase', entropy: new Uint8Array(32), generation: 1 }, password, params: FAST, network: NETWORKS.testnet.name });
  const before = JSON.stringify(file), opened = await ask('open', { vault: file, password });
  assert.equal(opened.address, ADDRESS);
  assert.equal('vault' in opened, false, 'opening asks for no new file to be written');
  const keysAt = g => { const k = keysFor(new Uint8Array(32), g); return { lattice: k.lattice.publicKey, hash: k.hash.publicKey }; };
  // back and forth, as a person switches
  for (const [id, generation, extra] of [['mainnet', 0, {}], ['testnet', 1, { from: ADDRESS }], ['mainnet', 0, {}]]) {
    const raw = Buffer.from((await ask('sign', { height: H, payment: pay(extra), network: on(id).name, generation, signer: ADDRESS })).hex, 'hex');
    const p = decodePayment(raw, on(id)), other = id === 'mainnet' ? 'testnet' : 'mainnet';
    assert.equal(p.from, ADDRESS, 'the same address on both');
    assert.equal(checkSignatures(p, on(id), keysAt(generation)), true, `good on the ${id}`);
    assert.equal(checkSignatures(p, on(id), keysAt(1 - generation)), false, 'and not with the other network’s keys');
    for (const g of [0, 1]) assert.equal(checkSignatures(decodePayment(raw, on(other)), on(other), keysAt(g)), false, `worth nothing on the ${other}`);
    assert.equal((await ask('publicKeys', { generation })).lattice, Buffer.from(keysAt(generation).lattice).toString('hex'), 'the keys shown are this network’s');
  }
  assert.equal(JSON.stringify(file), before, 'the file is byte for byte as it was');
  await ask('wipe');
});

test('nothing is signed when the network isn’t the one the person confirmed', { timeout: 60_000 }, async () => {
  const main = NETWORKS.mainnet.name, test_ = NETWORKS.testnet.name;
  await ask('restore', { phrase: PHRASE, password: 'practice-only-1234', network: main });
  for (const confirmed of [test_, '', 'mainnet', null]) for (const [job, args] of [['sign', { payment: pay() }], ['keyChange', { nonce: '0', keysStored: false }], ['recovery', { backup: `0x${'22'.repeat(32)}`, days: 365, nonce: '0' }]])
    await assert.rejects(ask(job, { ...args, height: H, network: main, generation: 0, confirmed }), /network changed after you confirmed[\s\S]*Nothing was signed/, `${job}, confirmed ${confirmed}`);
  assert.ok((await ask('sign', { height: H, payment: pay(), network: main, generation: 0, confirmed: main })).hex);
  await assert.rejects(ask('sign', { payment: pay(), height: H, network: main, generation: 0, confirmed: undefined }), /before an update[\s\S]*Nothing was signed[\s\S]*Reload/, 'a page from before this version is told to reload');
  await assert.rejects(ask('publicKeys', {}), /count of key changes/, 'without this network’s count, no keys are shown');
  await ask('wipe');
});

test('a new wallet’s file names no network; keys brought in without words name the one they came in on', { timeout: 60_000 }, async () => {
  const made = await ask('restore', { phrase: PHRASE, password: 'practice-only-1234', network: NETWORKS.mainnet.name });
  assert.equal('network' in made.vault, false);
  const changed = await ask('changePassword', { vault: made.vault, password: 'practice-only-1234', newPassword: 'another-practice-1234' });
  assert.equal('network' in changed.vault, false);
  assert.equal((await ask('open', { vault: changed.vault, password: 'another-practice-1234' })).address, ADDRESS);
  await ask('wipe');
});
