// Several accounts from the same 24 words: Account I, II, III… Each has a name the owner can change, and any but
// Account I can be hidden from the lists. The list is kept next to the locked wallet file. It holds names, addresses
// and the hidden mark only, never keys.
import { isAddress } from './money.js';
// How many accounts one set of 24 words can hold. Kept here (not with the word list) so the first screen needn't load it.
export const MAX_ACCOUNTS = 20;

const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function roman(n) {
  let out = '';
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}
export const defaultName = index => `Account ${roman(index + 1)}`;
export const NAME_MAX = 32;
// Whole characters, so an emoji is never cut in half at the end of a long name.
const chars = s => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s)].map(x => x.segment) : Array.from(s));
// Drops control and direction-flipping characters (they could make one name look like another), and squeezes spaces.
export const cleanName = (name, index) => chars(String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufeff]/g, '').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('').trim() || defaultName(index);
// Another account already has this name (letter case aside). Returns that account, or undefined.
export const sameName = (a, b) => { const plain = s => String(s).normalize('NFC').replace(/\u200d/g, '').toLocaleLowerCase(); return plain(a) === plain(b); };
export const nameTaken = (list, name, index) => list.find(a => a.index !== index && sameName(a.name, name));

// Always starts with account I, the wallet's own address. Drops anything damaged.
export function cleanAccounts(list, mainAddress) {
  const seen = new Set(), out = [{ index: 0, name: defaultName(0), address: mainAddress }];
  for (const a of Array.isArray(list) ? list : []) {
    if (!Number.isInteger(a?.index) || a.index < 0 || a.index >= MAX_ACCOUNTS || seen.has(a.index) || !isAddress(a.address)) continue;
    if (a.index === 0 && a.address !== mainAddress) continue;
    seen.add(a.index);
    // hidden: only off the lists. The account and its coins stay; the 24 words always bring it back. Account I never hides.
    const entry = { index: a.index, name: cleanName(a.name, a.index), address: a.address, ...(a.hidden === true && a.index > 0 && { hidden: true }) };
    if (a.index === 0) out[0] = entry; else out.push(entry);
  }
  return out.sort((x, y) => x.index - y.index);
}
export const nextIndex = list => { for (let i = 0; i < MAX_ACCOUNTS; i++) if (!list.some(a => a.index === i)) return i; return -1; };

// A new wallet's name in the wallet list: Wallet I, II… for wallets with keys, "Watched 0x1234" for an address.
export function walletName(list, kind, address) {
  if (kind === 'watch') return `Watched ${address.slice(0, 6)}`;
  for (let n = 1; ; n++) { const name = `Wallet ${roman(n)}`; if (!list.some(w => w.name === name)) return name; }
}
