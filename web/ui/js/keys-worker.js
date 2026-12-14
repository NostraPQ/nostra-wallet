// Holds the wallet's secret while it's unlocked. The page only gets addresses, signatures and locked files.
// Locking the wallet zeroes the key bytes, then ends this worker. Strings (like the 24 words when shown) can't be
// zeroed in JavaScript, so the words are only made when asked for and never kept here.
import { importBackup } from '/chain/backup.js';
import { fromHex, toHex } from '/chain/bytes.js';
import { addressOf, carried, checkHash, checkLattice, decodePayment, keysAddress, signPayment } from '/chain/payment.js';
import { expiryFrom } from '/chain/rules.js';
import { anyNetwork, fileNetwork, networkNamed } from '../../core/networks.js';
import { addressFor, entropyToPhrase, keysFor, newEntropy, normalisePhrase, phraseToEntropy, wipeKeys } from '../../core/phrase.js';
import { KDF, lockVault, openVault, passwordProblem } from '../../core/vault.js';
import { makeFileProof } from '../../core/fileproof.js';
import { keyChangeFee, prepareKeyChange } from '../../core/keychange.js';
import { prepareRecovery } from '../../core/recovery.js';

let secret = null; // { kind, entropy?, generation?, keys? }
let keys = null; // the keys of the account in use (account I uses the current key generation)
let main = ''; // the wallet's address: account I, which the wallet file is bound to
let address = ''; // the address of the account in use
let account = 0;
let home = ''; // the network the open wallet's file is for (its name): the only one these keys sign for
let anyNet = false; // a 24-word file with no network line: it signs for any network on the list (core/networks.js)
let pending = null; // 32 random bytes waiting for a password, while a new wallet is being made
let ready = null; // the keys and address for `pending`, made in the background while the words are written down

const keysOf = index => (secret.kind === 'phrase' ? keysFor(secret.entropy, index === 0 ? secret.generation : 0, index) : secret.keys);
const use = (s, made = null) => {
  wipe();
  secret = s; account = 0;
  keys = made ?? keysOf(0);
  main = address = s.address ?? (s.kind === 'phrase' ? addressFor(s.entropy) : keysAddress(s.keys));
};
// Drops a new wallet's words that were never finished: the random bytes and any keys made from them are zeroed.
function forget() {
  if (ready) wipeKeys(ready.keys);
  pending?.fill(0);
  pending = null; ready = null;
}
const MAX_WRONG_CHECKS = 5; let wrongChecks = 0; // backup checks that had a wrong word, since the last unlock
function wipe() {
  wrongChecks = 0;
  if (keys && keys !== secret?.keys) wipeKeys(keys);
  if (secret?.entropy) secret.entropy.fill(0);
  if (secret?.keys) wipeKeys(secret.keys);
  secret = null; keys = null; account = 0; home = ''; anyNet = false;
}
function switchTo(index) {
  if (!secret) throw new Error('Unlock the wallet first.');
  if (index !== 0 && secret.kind !== 'phrase') throw new Error('Extra accounts need a wallet made from 24 words.');
  const next = keysOf(index);
  if (keys && keys !== secret.keys) wipeKeys(keys);
  // Account I keeps its address after a key change: the address is the fingerprint of its FIRST keys, while `next`
  // may be a later generation. Other accounts never change keys here, so their address is their keys' fingerprint.
  keys = next; account = index; address = index === 0 ? main : keysAddress(next);
}
// The key generation to sign with is the one the network's chain has for the account, asked by the page just
// before signing (a key change happens on one network only; the same words may have changed keys elsewhere, in
// another app too). The number in the wallet file is only a remembered copy. Account I is the one whose keys change.
function atGeneration(generation) {
  if (secret.kind !== 'phrase') return;
  if (!Number.isInteger(generation) || generation < 0 || generation > 0xffff) throw new Error('The wallet needs this network’s count of key changes first. Nothing was signed.');
  if (account !== 0) {
    if (generation !== 0) throw new Error('This account changed its keys elsewhere. This wallet can’t sign for it yet. Nothing was signed.');
    return;
  }
  if (generation === secret.generation && keys) return;
  const next = keysFor(secret.entropy, generation, 0);
  if (keys && keys !== secret.keys) wipeKeys(keys);
  keys = next; secret.generation = generation;
}
const summary = () => ({ address, main, account, kind: secret.kind, generation: Number.isInteger(secret.generation) ? secret.generation : 0 }); // a number only: a crafted file can't put text on the page through it
const sealed = password => lockVault({ address: main, secret: secret.kind === 'phrase' ? { kind: 'phrase', entropy: secret.entropy, generation: secret.generation } : { kind: 'keys', keys: secret.keys }, password, ...(home && { network: home }) });

// The network from this wallet's own list (core/networks.js), by its name: { name, genesis }. Both go into every
// signature. What the page sends is only ever a name to look up here; a first block it sends is not used.
function listed(network) {
  const on = networkNamed(typeof network === 'string' ? network : network?.name);
  if (!on || on.hidden || !on.genesis) throw new Error('This wallet doesn’t work with that network.');
  return { name: on.name, genesis: on.genesis };
}
// A new wallet's file is made for one network, named when it is made.
function settle(network) {
  home = listed(network).name; anyNet = false;
}
// The keys sign for the network their wallet file names, and for no other. This is checked here, next to the
// keys, as well as on the page.
function signingFor(network) {
  const on = listed(network);
  if (anyNet) return on;
  if (!home || on.name !== home) throw new Error('This wallet file is for another network. Nothing was signed.');
  return on;
}

// Both signatures of a decoded payment, checked here. Forms 1 and 4 carry their keys, and the address is their
// fingerprint. The short forms leave the keys out, so `given` are the keys the chain keeps for the sender
// ({ lattice, hash }, as hex or bytes). `keysFrom` says how far the keys are tied to the sender's address:
//   'payment'  the payment carries them, and the address is their fingerprint
//   'address'  the node gave them, and they are the address's own first keys (their fingerprint is the address)
//   'node'     the node gave them and they don't match the address: only right after a key change
//   'none'     no keys, so nothing could be checked
function sigView(payment, network, given = null) {
  let keys = carried(payment), keysFrom = 'payment';
  if (!keys) {
    try {
      keys = given?.lattice && given?.hash ? { lattice: typeof given.lattice === 'string' ? fromHex(given.lattice) : given.lattice, hash: typeof given.hash === 'string' ? fromHex(given.hash) : given.hash } : null;
    } catch { keys = null; }
    keysFrom = !keys ? 'none' : addressOf(keys.lattice, keys.hash) === payment.from ? 'address' : 'node';
  }
  const check = f => (keys ? f(payment, network, keys) : false);
  return {
    id: payment.id, kind: payment.kind, form: payment.version, from: payment.from, to: payment.to, amount: String(payment.amount), fee: String(payment.fee), nonce: String(payment.nonce), expires: payment.expires, keysFrom,
    lattice: { name: 'ML-DSA-65', key: keys ? toHex(keys.lattice) : '', signature: toHex(payment.latticeSignature), valid: check(checkLattice) },
    hash: { name: 'SLH-DSA-SHA2-128s', key: keys ? toHex(keys.hash) : '', signature: toHex(payment.hashSignature), valid: check(checkHash) },
  };
}
// The last block a payment may go into: about a day after `height`, as the CLI wallet and the faucet do.
const expiresAfter = (network, height) => {
  const h = Number(height);
  if (!Number.isSafeInteger(h) || h <= 0) return 0;
  return expiryFrom(networkNamed(network?.name) ?? { blockSeconds: 60 }, h);
};

const jobs = {
  ready() { return true; },
  // The words come first and at once; the slow key work runs afterwards with prepare().
  newPhrase() { forget(); pending = newEntropy(); return { words: entropyToPhrase(pending).split(' ') }; },
  prepare() { if (pending && !ready) ready = { keys: keysFor(pending, 0, 0), address: addressFor(pending) }; return Boolean(ready); },
  forget() { forget(); return true; },
  async create({ password, network }) {
    if (!pending) throw new Error('Start again: the new backup words were lost.');
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    listed(network); // refused before anything is made
    use({ kind: 'phrase', entropy: pending, generation: 0, ...(ready ? { address: ready.address } : {}) }, ready?.keys);
    pending = null; ready = null; // now owned by `secret`, wiped on lock
    settle(network);
    return { ...summary(), vault: await sealed(password) };
  },
  async restore({ phrase, password, generation = 0, network }) {
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    listed(network);
    use({ kind: 'phrase', entropy: phraseToEntropy(phrase), generation: Number(generation) || 0 });
    settle(network);
    return { ...summary(), vault: await sealed(password) };
  },
  // An older wallet file (version 1, from the first web wallet or `node wallet.js new`). It has keys but no words.
  async importOld({ backup, password, newPassword, network }) {
    listed(network);
    const read = await importBackup(JSON.stringify(backup), password);
    use({ kind: 'keys', keys: read });
    settle(network);
    return { ...summary(), vault: await sealed(newPassword || password) };
  },
  // `seen`: for a file from before files named their network, the network this device first used it on.
  async open({ vault, password, account: index = 0, reseal = false, seen = '' }) {
    const s = await openVault(vault, password);
    use({ ...s, address: vault.address });
    anyNet = anyNetwork(vault, s.kind);
    home = anyNet ? '' : fileNetwork(vault, seen);
    if (s.kind === 'keys' && keysAddress(s.keys) !== vault.address) { wipe(); throw new Error('This wallet file’s keys don’t match its address.'); }
    if (s.kind === 'phrase' && addressFor(s.entropy) !== vault.address) { wipe(); throw new Error('This wallet file’s words don’t match its address.'); }
    if (index) { try { switchTo(index); } catch { /* falls back to account I */ } }
    // A file brought in from outside may have been made with lighter lock settings (fewer scrypt rounds), which
    // makes its password cheaper to guess. It is locked again the current way before it is kept. If its password is
    // too short for today's rule, the file stays as it came.
    if (reseal && (vault.kdf.N < KDF.N || vault.kdf.r < KDF.r || vault.kdf.p < KDF.p)) {
      try { return { ...summary(), vault: await sealed(password) }; } catch { /* kept as it came */ }
    }
    return summary();
  },
  // Accounts II, III…: same words, their own keys. Only addresses leave the worker.
  useAccount({ index }) { switchTo(Number(index)); return summary(); },
  addAccount({ index }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    if (secret.kind !== 'phrase') throw new Error('Extra accounts need a wallet made from 24 words.');
    const k = keysFor(secret.entropy, 0, Number(index));
    try { return { index: Number(index), address: keysAddress(k) }; } finally { wipeKeys(k); }
  },
  // The backup check: three words typed from paper, compared here. The words themselves never leave the worker.
  checkWords({ picks }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    if (secret.kind !== 'phrase') throw new Error('This wallet has no 24 words to check.');
    // Exactly three places a time, and a few wrong tries per unlock: enough for someone reading from paper, useless
    // for guessing the words one by one without the password.
    const asked = Object.entries(picks ?? {}).map(([i, w]) => [Number(i), w]);
    if (asked.length !== 3 || new Set(asked.map(([i]) => i)).size !== 3 || asked.some(([i]) => !Number.isInteger(i) || i < 0 || i > 23)) throw new Error('The check takes three words.');
    if (wrongChecks >= MAX_WRONG_CHECKS) throw new Error('Too many wrong tries. Log out, unlock again, then check your backup.');
    const words = entropyToPhrase(secret.entropy).split(' ');
    const wrong = asked.filter(([i, w]) => normalisePhrase(w)[0] !== words[i]).map(([i]) => i);
    if (wrong.length) wrongChecks++;
    return { wrong };
  },
  recovery({ backup, days, network, nonce, generation }) {
    if (!keys) throw new Error('Unlock the wallet first.');
    const on = signingFor(network);
    atGeneration(generation);
    return prepareRecovery({ keys, address, backup, days, network: on.name, nonce });
  },
  wipe() { wipe(); forget(); return { wiped: true }; },
  async checkPassword({ vault, password }) { const s = await openVault(vault, password); s.entropy?.fill(0); wipeKeys(s.keys); return { ok: true }; },
  async phrase({ vault, password }) {
    const s = await openVault(vault, password);
    if (s.kind !== 'phrase') { wipeKeys(s.keys); throw new Error('This wallet came from an older file, so it has no 24 words. Make a new wallet and move the coins to keep a word backup.'); }
    try { return { words: entropyToPhrase(s.entropy).split(' ') }; } finally { s.entropy.fill(0); }
  },
  async changePassword({ vault, password, newPassword }) {
    const s = await openVault(vault, password); s.entropy?.fill(0); wipeKeys(s.keys);
    return { vault: await sealed(newPassword) };
  },
  // `payment.from` set: the short form, for an account whose keys the chain keeps (core/node.js signingFields).
  // `height` is the node's newest block: the payment expires about a day after it.
  // `signer`: the address the page shows as the sender. If the keys here are another wallet's or account's, nothing
  // is signed (the page and the worker must never disagree on who pays).
  sign({ payment, network, height = 0, generation, signer }) {
    if (!keys) throw new Error('Unlock the wallet first.');
    if (signer !== undefined && signer !== address) throw new Error('The wallet open for signing isn’t the one on screen. Nothing was signed. Lock the wallet and open it again.');
    if (payment.from !== undefined && payment.from !== address) throw new Error('This payment names another account as the sender. Nothing was signed.');
    const on = signingFor(network);
    atGeneration(generation);
    // A payment always carries a last block. Without the node's newest block it would never expire, so nothing is signed.
    const expires = expiresAfter(on, height);
    if (!expires) throw new Error('The node hasn’t said its newest block yet. Nothing was signed. Try again in a moment.');
    const p = { to: payment.to, amount: BigInt(payment.amount), fee: BigInt(payment.fee), nonce: BigInt(payment.nonce), ...(payment.from !== undefined && { from: payment.from }), expires };
    const hex = toHex(signPayment(keys, p, on));
    return { hex, view: sigView(decodePayment(fromHex(hex), on), on, { lattice: keys.lattice.publicKey, hash: keys.hash.publicKey }) };
  },
  // Checks both signatures of any payment, on this device. `keys` are the sender's keys the node keeps, for the
  // short forms that leave them out.
  verify({ hex, network, keys: given = null }) { const on = listed(network); return sigView(decodePayment(fromHex(hex), on), on, given); },
  keyChange({ network, nonce, generation, keysStored, height = 0, signer }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    if (signer !== undefined && signer !== address) throw new Error('The wallet open for signing isn’t the one on screen. Nothing was signed. Lock the wallet and open it again.');
    if (secret.kind !== 'phrase') throw new Error('Key changes need a wallet made from 24 words.');
    if (account !== 0) throw new Error('Key changes work for Account I for now. Switch to it first.');
    const on = signingFor(network);
    atGeneration(generation);
    const expires = expiresAfter(on, height);
    if (!expires) throw new Error('The node hasn’t said its newest block yet. Nothing was signed. Try again in a moment.');
    const stored = Boolean(keysStored) || generation > 0, fee = keyChangeFee(stored, networkNamed(on.name)?.feePerKB); // its network's rate
    return prepareKeyChange({ entropy: secret.entropy, generation, address, network: on, nonce: BigInt(nonce), keysStored: stored, fee, expires });
  },
  // The proof the desktop app asks for before it writes over this wallet's locked file (core/fileproof.js): signed
  // by the wallet's first keys, over its address and the new file's locked part. Only public keys leave.
  fileProof({ data }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    const first = secret.kind === 'phrase' ? keysFor(secret.entropy, 0, 0) : secret.keys;
    try { return makeFileProof(first, main, data); } finally { if (first !== secret.keys) wipeKeys(first); }
  },
  publicKeys() {
    if (!keys) throw new Error('Unlock the wallet first.');
    return { lattice: toHex(keys.lattice.publicKey), hash: toHex(keys.hash.publicKey), generation: secret.generation ?? 0 };
  },
};

onmessage = async ({ data: { id, job, args } }) => {
  try { postMessage({ id, answer: await jobs[job](args ?? {}) }); } catch (error) { postMessage({ id, error: error.message }); }
};
