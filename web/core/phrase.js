// The 24-word backup, and how it makes both keys. Only hashing is used: no elliptic-curve maths and no HD paths.
//
//   24 words = 256 random bits + an 8-bit check (the first byte of their SHA-256), 11 bits a word.
//   keys for generation g:
//     lattice seed (32 bytes) = SHA-512("Nostra keys v1\nML-DSA-65\n"     || g as 4 bytes || entropy)[0..32]
//     hash seed    (48 bytes) = SHA-512("Nostra keys v1\nSLH-DSA-128s\n"  || g as 4 bytes || entropy)[0..48]
//   Accounts II, III… (account 1, 2…) add "account n\n" after "Nostra keys v1\n"; account I is exactly as above.
//   The address is always the address of generation 0. Generation 1, 2… are the keys after each key change,
//   so the same 24 words bring back every key the wallet has ever used. Works in a browser and in Node.
import { sha512 } from '../vendor/hashes/sha2.js';
import { concat, fromNumber, text, toHex, fromHex } from '../../../chain/bytes.js';
import { createKeys, keysAddress } from '../../../chain/payment.js';

export { ENTROPY_BYTES, PHRASE_WORDS, MAX_ACCOUNTS, newEntropy, entropyToPhrase, normalisePhrase, phraseToEntropy, checkPhrase } from './backup-words.js';
import { ENTROPY_BYTES, MAX_ACCOUNTS } from './backup-words.js';

export function seedsFor(entropy, generation = 0, account = 0) {
  if (!Number.isInteger(generation) || generation < 0 || generation > 0xffff) throw new RangeError('Key generation must be 0 to 65535.');
  if (!Number.isInteger(account) || account < 0 || account >= MAX_ACCOUNTS) throw new RangeError(`Accounts go from I to ${MAX_ACCOUNTS}.`);
  const g = fromNumber(generation, 4), a = account ? `account ${account}\n` : '';
  const full = sha512(concat(text(`Nostra keys v1\n${a}ML-DSA-65\n`), g, entropy)), half = sha512(concat(text(`Nostra keys v1\n${a}SLH-DSA-128s\n`), g, entropy));
  const seeds = { lattice: full.slice(0, 32), hash: half.slice(0, 48) };
  full.fill(0); half.fill(0);
  return seeds;
}

// The seeds are wiped once the keys are made, so only the keys stay in memory.
export function keysFor(entropy, generation = 0, account = 0) {
  const seeds = seedsFor(entropy, generation, account);
  try { return createKeys(seeds.lattice, seeds.hash); } finally { seeds.lattice.fill(0); seeds.hash.fill(0); }
}

// Zeroes the secret halves of a key pair, as far as JavaScript allows.
export function wipeKeys(keys) {
  for (const k of [keys?.lattice?.secretKey, keys?.hash?.secretKey]) if (k instanceof Uint8Array) k.fill(0);
}

// The address never changes, even after a key change: it comes from generation 0.
export const addressFor = (entropy, account = 0) => { const k = keysFor(entropy, 0, account); try { return keysAddress(k); } finally { wipeKeys(k); } };

export { toHex, fromHex };
