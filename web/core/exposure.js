// "Is my key exposed?" for Bitcoin and Ethereum addresses. A public key that's visible on a chain is what a future
// quantum computer would attack. An address alone is only a hash of the key, until the key is shown by spending.
//
// This file only reads the address itself. Whether an address has ever spent needs public chain data:
//   Bitcoin:  mempool.space  GET https://mempool.space/api/address/<address>   (chain_stats.spent_txo_count > 0)
//   Ethereum: a public node  eth_getTransactionCount(<address>, "latest")     (more than 0 means it has signed)
// The wallet doesn't call either yet. It only says what it would ask.
import { sha256 } from '../vendor/hashes/sha2.js';
import { keccak_256 } from '../../../clavis/vendor/hashes/sha3.js'; // above the site's top on the web, the project's folder in the desktop app
const BASE58 = /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const BECH32 = /^(bc1)([qp])[02-9ac-hj-np-z]{38,58}$/;

export const SOURCES = {
  bitcoin: { name: 'mempool.space', url: 'https://mempool.space/api/address/', reads: 'how many times the address has spent' },
  ethereum: { name: 'a public Ethereum node (publicnode.com)', url: 'https://ethereum-rpc.publicnode.com', reads: 'how many transactions the address has sent' },
};

// Every Bitcoin address carries a checksum, and an Ethereum address does in its capitals. One that doesn't match is a typo:
// it gets no answer, since the address can't be anybody's.
const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l', B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function bech32Good(a) { // lower case, bc1…; version 0 (bc1q) by BIP 173, later ones (bc1p) by BIP 350
  let c = 1;
  const next = v => { const top = c >>> 25; c = ((c & 0x1ffffff) << 5) ^ v; [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => { if ((top >>> i) & 1) c ^= g; }); };
  for (const v of [3, 3, 0, 2, 3]) next(v); // "bc": the high bits of each letter, a zero, the low bits
  for (const ch of a.slice(3)) next(CHARSET.indexOf(ch));
  return (c >>> 0) === (a[3] === 'q' ? 1 : 0x2bc830a3);
}
export function base58Good(a) {
  let n = 0n;
  for (const ch of a) n = n * 58n + BigInt(B58.indexOf(ch));
  if (n >> 200n) return false; // 25 bytes: the kind, 20 of hash, 4 of checksum
  const b = Uint8Array.from({ length: 25 }, (_, i) => Number((n >> BigInt(8 * (24 - i))) & 0xffn)), sum = sha256(sha256(b.subarray(0, 21)));
  if (/^1*/.exec(a)[0].length !== b.findIndex(x => x)) return false; // one leading 1 for each leading zero byte: 25 bytes, no more and no fewer
  return b[0] === (a[0] === '1' ? 0 : 5) && [0, 1, 2, 3].every(i => sum[i] === b[21 + i]);
}
export function ethereumGood(a) { // EIP-55; all in one case carries no checksum
  const h = a.slice(2), low = h.toLowerCase();
  if (h === low || h === h.toUpperCase()) return true;
  const k = keccak_256(new TextEncoder().encode(low));
  return [...low].every((ch, i) => h[i] === (((k[i >> 1] >> (i % 2 ? 0 : 4)) & 15) >= 8 ? ch.toUpperCase() : ch));
}
const typo = (kind, what) => ({ chain: '', type: '', verdict: 'unknown', why: `This looks like ${kind} address, but ${what}. Check it for a typo.` });

// { chain, type, verdict: 'exposed' | 'if-spent' | 'unknown', why }
export function classify(input) {
  const a = String(input ?? '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a) && !ethereumGood(a)) return typo('an Ethereum', 'its capitals don’t match its checksum');
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return { chain: 'ethereum', type: 'Ethereum account', verdict: 'if-spent', why: 'An Ethereum account shows its public key with its opening transaction. If it has ever sent anything, the key is visible.' };
  if (/^0x[0-9a-f]{64}$/i.test(a)) return { chain: 'nostra', type: 'Nostra address', verdict: 'safe', why: 'This is a Nostra address. Its keys are post-quantum, so a visible key doesn’t help a quantum computer.' };
  const lower = a.toLowerCase(), b = BECH32.exec(lower);
  if (b && (a === lower || a === a.toUpperCase())) {
    if (!bech32Good(lower)) return typo('a Bitcoin', 'its checksum doesn’t match');
    if (b[2] === 'p' && lower.length === 62) return { chain: 'bitcoin', type: 'Bitcoin Taproot (bc1p)', verdict: 'exposed', why: 'Taproot addresses hold the public key itself, so it is visible from the moment coins arrive.' };
    if (b[2] === 'q' && lower.length === 42) return { chain: 'bitcoin', type: 'Bitcoin SegWit (bc1q)', verdict: 'if-spent', why: 'The address is a hash of the key. The key becomes visible once coins are spent from it.' };
    if (b[2] === 'q' && lower.length === 62) return { chain: 'bitcoin', type: 'Bitcoin script (bc1q, long)', verdict: 'if-spent', why: 'A script address. Its keys show when it is spent from.' };
  }
  if (BASE58.test(a)) {
    if (!base58Good(a)) return typo('a Bitcoin', 'its checksum doesn’t match');
    if (a[0] === '1') return { chain: 'bitcoin', type: 'Bitcoin legacy (1…)', verdict: 'if-spent', why: 'The address is a hash of the key. The key becomes visible once coins are spent from it.' };
    return { chain: 'bitcoin', type: 'Bitcoin script (3…)', verdict: 'if-spent', why: 'A script address. Its keys show when it is spent from.' };
  }
  return { chain: '', type: '', verdict: 'unknown', why: 'This doesn’t look like a Bitcoin or Ethereum address.' };
}
