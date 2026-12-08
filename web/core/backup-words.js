// The 24 words alone: making them, reading them back and checking them. Only SHA-256 and the word list, so the
// screens can check typed words without loading the post-quantum key code (that lives in phrase.js and the key worker).
import { sha256 } from '../vendor/hashes/sha2.js';
import { WORDS } from './words.js';

export const ENTROPY_BYTES = 32;
export const PHRASE_WORDS = 24;
const INDEX = new Map(WORDS.map((word, i) => [word, i]));

export function newEntropy() {
  return crypto.getRandomValues(new Uint8Array(ENTROPY_BYTES));
}

export function entropyToPhrase(entropy) {
  if (!(entropy instanceof Uint8Array) || entropy.length !== ENTROPY_BYTES) throw new TypeError('The backup needs 32 random bytes.');
  const bits = [...entropy, sha256(entropy)[0]].map(byte => byte.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{11}/g).map(chunk => WORDS[parseInt(chunk, 2)]).join(' ');
}

// Words may be typed in any case, with extra spaces, or as their first four letters. A numbered list ("1. cactus",
// as Copy words gives it) and commas between words are read too: numbers and punctuation around a word are dropped.
export function normalisePhrase(input) {
  return String(input ?? '').toLowerCase().trim().split(/[\s,;]+/).map(word => word.replace(/^[^a-z]+|[^a-z]+$/g, '')).filter(Boolean).map(word => {
    if (INDEX.has(word)) return word;
    if (word.length >= 4) {
      const found = WORDS.filter(known => known.startsWith(word.slice(0, 4)));
      if (found.length === 1 && found[0].startsWith(word)) return found[0];
    }
    return word;
  });
}

export function phraseToEntropy(input) {
  const words = normalisePhrase(input);
  if (words.length !== PHRASE_WORDS) throw new Error(`The backup has ${PHRASE_WORDS} words. This has ${words.length}.`);
  const unknown = words.findIndex(word => !INDEX.has(word));
  if (unknown >= 0) throw new Error(`Word ${unknown + 1}, “${words[unknown]}”, isn’t on the list of backup words.`);
  const bits = words.map(word => INDEX.get(word).toString(2).padStart(11, '0')).join('');
  const bytes = Uint8Array.from(bits.match(/.{8}/g), chunk => parseInt(chunk, 2));
  const entropy = bytes.subarray(0, ENTROPY_BYTES);
  if (sha256(entropy)[0] !== bytes[ENTROPY_BYTES]) throw new Error('These words don’t check out. One may be wrong or in the wrong place.');
  return Uint8Array.from(entropy);
}

export const checkPhrase = input => {
  try { phraseToEntropy(input); return ''; } catch (error) { return error.message; }
};

export { MAX_ACCOUNTS } from './accounts.js';
