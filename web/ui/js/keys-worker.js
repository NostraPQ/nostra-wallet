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
import { heightProblem } from '../../core/trust.js';
// One step up past the site's top, as core/ does: a browser stays at /clavis/, a test copy finds the project's clavis/.
import { ml_dsa65 } from '../../../../clavis/vendor/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '../../../../clavis/vendor/post-quantum/slh-dsa.js';

// A file's public keys are never believed: they are worked out again from its secret ones. Otherwise a file could carry
// someone else's public keys (and so their address) beside other secret keys: it would show that address to be paid to,
// and nothing it signs would count (private reports, December 2026).
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const keysBelong = k => sameBytes(ml_dsa65.getPublicKey(k.lattice.secretKey), k.lattice.publicKey) && sameBytes(slh_dsa_sha2_128s.getPublicKey(k.hash.secretKey), k.hash.publicKey);

let secret = null; // { kind, entropy?, generation?, keys? }
const generations = new Map(); // key generation → this account's public keys then, as hex (ownKeys)
let keys = null; // the keys of the account in use (account I uses the current key generation)
let main = ''; // the wallet's address: account I, which the wallet file is bound to
let address = ''; // the address of the account in use
let account = 0;
let home = ''; // a file with keys but no 24 words: the one network it signs for (its name)
let anyNet = false; // a wallet made from 24 words: it signs for any network on the list (core/networks.js)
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
  wrongChecks = 0; generations.clear();
  if (keys && keys !== secret?.keys) wipeKeys(keys);
  if (secret?.entropy) secret.entropy.fill(0);
  if (secret?.keys) wipeKeys(secret.keys);
  secret = null; keys = null; account = 0; home = ''; anyNet = false; main = ''; address = '';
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
  // A file with keys but no 24 words has only its first keys: if the chain says they were changed, they can't sign there.
  if (secret.kind !== 'phrase') { if (Number(generation) > 0) throw new Error('This account changed its keys, and this wallet file has only its first keys. Nothing was signed.'); return; }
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
// A new wallet made from 24 words works on every network, so its file names none. Keys without words keep to the network
// they were brought in on.
function settle(network) {
  const on = listed(network).name; anyNet = secret.kind === 'phrase'; home = anyNet ? '' : on;
}
// What may be signed for a network, checked here, next to the keys, as well as on the page. `confirmed` is the name of
// the network the person saw when they said yes: if the page is on another one by now, nothing is signed.
function signingFor(network, confirmed) {
  const on = listed(network);
  if (confirmed === undefined) throw new Error('This page is from before an update. Nothing was signed. Reload the page and try again.');
  if (confirmed !== on.name) throw Object.assign(new Error('The network changed after you confirmed. Nothing was signed.'), { final: true });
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
// The last block a payment may go into: about a day after `height`, as the CLI wallet and the faucet do. The height is the
// node's word, so one the clock can't explain is refused (core/trust.js): a node that made one up could get a payment
// signed that never expires.
const expiresAfter = (network, height) => {
  const known = networkNamed(network?.name), problem = heightProblem(known, height);
  if (problem) throw new Error(problem);
  return expiryFrom(known, Number(height));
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
    const weak = passwordProblem(newPassword || password);
    if (weak) { wipeKeys(read); throw new Error(newPassword ? weak : 'This file’s password is too easy to guess for this wallet. Choose a new one below.'); }
    if (!keysBelong(read)) { wipeKeys(read); throw new Error('This wallet file’s keys don’t belong together. It was changed, or it isn’t a real wallet file.'); }
    use({ kind: 'keys', keys: read });
    settle(network);
    return { ...summary(), vault: await sealed(newPassword || password) };
  },
  // `seen`: for a file from before files named their network, the network this device first used it on.
  async open({ vault, password, account: index = 0, reseal = false, seen = '' }) {
    const s = await openVault(vault, password);
    // The file's secret must make its address before it is used. A file that fails leaves nothing unlocked: its own
    // secret and whatever was open before are wiped, the addresses too (a private report, 20 Dec).
    const drop = () => { s.entropy?.fill(0); if (s.keys) wipeKeys(s.keys); wipe(); };
    if (s.kind === 'keys' && !(keysBelong(s.keys) && keysAddress(s.keys) === vault.address)) { drop(); throw new Error('This wallet file’s keys don’t match its address.'); }
    if (s.kind === 'phrase' && addressFor(s.entropy) !== vault.address) { drop(); throw new Error('This wallet file’s words don’t match its address.'); }
    let any, from;
    try { any = anyNetwork(vault, s.kind); from = any ? '' : fileNetwork(vault, seen); } catch (e) { drop(); throw e; }
    use({ ...s, address: vault.address });
    anyNet = any; home = from;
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
  recovery({ backup, days, network, nonce, generation, signer, confirmed }) {
    if (!keys) throw new Error('Unlock the wallet first.');
    if (signer !== undefined && signer !== address) throw new Error('The wallet open for signing isn’t the one on screen. Nothing was signed. Lock the wallet and open it again.');
    const on = signingFor(network, confirmed);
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
  // A new password for the open wallet's own file. Only that file, opened with its password, is locked again: its own
  // secret, never the one held here. Locking the open wallet's secret under any file's password would let code in the
  // page take the words without this wallet's password, with a dummy file of its own (a private report, 20 Dec 2026).
  async changePassword({ vault, password, newPassword }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    const s = await openVault(vault, password);
    try {
      const own = vault?.address === main && s.kind === secret.kind && (s.kind === 'phrase' ? addressFor(s.entropy) === main : keysAddress(s.keys) === main);
      if (!own) throw new Error('That isn’t this wallet’s file. Nothing was changed.');
      const keep = s.kind === 'phrase' ? { kind: 'phrase', entropy: s.entropy, generation: s.generation } : { kind: 'keys', keys: s.keys };
      return { vault: await lockVault({ address: main, secret: keep, password: newPassword, ...(home && { network: home }) }) };
    } finally { s.entropy?.fill(0); if (s.keys) wipeKeys(s.keys); }
  },
  // `payment.from` set: the short form, for an account whose keys the chain keeps (core/node.js signingFields).
  // `height` is the node's newest block: the payment expires about a day after it.
  // `signer`: the address the page shows as the sender. If the keys here are another wallet's or account's, nothing
  // is signed (the page and the worker must never disagree on who pays).
  sign({ payment, network, height = 0, generation, signer, confirmed }) {
    if (!keys) throw new Error('Unlock the wallet first.');
    if (signer !== undefined && signer !== address) throw new Error('The wallet open for signing isn’t the one on screen. Nothing was signed. Lock the wallet and open it again.');
    if (payment.from !== undefined && payment.from !== address) throw new Error('This payment names another account as the sender. Nothing was signed.');
    const on = signingFor(network, confirmed);
    atGeneration(generation);
    // A payment always carries a last block, from the node's newest block, checked against the clock (expiresAfter).
    const expires = expiresAfter(on, height);
    const p = { to: payment.to, amount: BigInt(payment.amount), fee: BigInt(payment.fee), nonce: BigInt(payment.nonce), ...(payment.from !== undefined && { from: payment.from }), expires };
    const hex = toHex(signPayment(keys, p, on));
    return { hex, view: sigView(decodePayment(fromHex(hex), on), on, { lattice: keys.lattice.publicKey, hash: keys.hash.publicKey }) };
  },
  // Checks both signatures of any payment, on this device. `keys` are the sender's keys the node keeps, for the
  // short forms that leave them out.
  verify({ hex, network, keys: given = null }) { const on = listed(network); return sigView(decodePayment(fromHex(hex), on), on, given); },
  keyChange({ network, nonce, generation, keysStored, height = 0, signer, confirmed }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    if (signer !== undefined && signer !== address) throw new Error('The wallet open for signing isn’t the one on screen. Nothing was signed. Lock the wallet and open it again.');
    if (secret.kind !== 'phrase') throw new Error('Key changes need a wallet made from 24 words.');
    if (account !== 0) throw new Error('Key changes work for Account I for now. Switch to it first.');
    const on = signingFor(network, confirmed);
    atGeneration(generation);
    const expires = expiresAfter(on, height);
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
  // Whether public keys a node gave are this wallet's own, for this account and any key generation up to `upTo` (the
  // network's count of key changes, at most 64). A node can name any keys; only the wallet's own may prove a payment number.
  ownKeys({ lattice, hash, upTo = 0 }) {
    if (!secret) throw new Error('Unlock the wallet first.');
    const shown = k => `${toHex(k.lattice.publicKey)} ${toHex(k.hash.publicKey)}`, asked = `${lattice} ${hash}`;
    if (secret.kind !== 'phrase' || account !== 0) return shown(keys) === asked;
    // At most a few past the count this file remembers, so a node can't make the worker work through 64 key pairs.
    const top = Math.min(Math.max(0, Math.floor(Number(upTo) || 0)), 64, (Number(secret.generation) || 0) + 8);
    // Each generation is worked out once while the wallet is open (public keys only): a node that keeps listing made-up
    // payments can't keep the worker busy, which would hold off the lock.
    for (let g = 0; g <= top; g++) {
      if (!generations.has(g)) { const k = keysFor(secret.entropy, g); try { generations.set(g, shown(k)); } finally { wipeKeys(k); } }
      if (generations.get(g) === asked) return true;
    }
    return false;
  },
  // The keys in use on one network: `generation` is that network's own count of key changes for this account.
  publicKeys({ generation }) {
    if (!keys) throw new Error('Unlock the wallet first.');
    atGeneration(generation);
    return { lattice: toHex(keys.lattice.publicKey), hash: toHex(keys.hash.publicKey), generation: secret.generation ?? 0 };
  },
};

onmessage = async ({ data: { id, job, args } }) => {
  try { postMessage({ id, answer: await jobs[job](args ?? {}) }); } catch (error) { postMessage({ id, error: error.message }); }
};
