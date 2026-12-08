// "Is my key exposed?" for Bitcoin and Ethereum addresses. A public key that's visible on a chain is what a future
// quantum computer would attack. An address alone is only a hash of the key, until the key is shown by spending.
//
// This file only reads the address itself. Whether an address has ever spent needs public chain data:
//   Bitcoin:  mempool.space  GET https://mempool.space/api/address/<address>   (chain_stats.spent_txo_count > 0)
//   Ethereum: a public node  eth_getTransactionCount(<address>, "latest")     (more than 0 means it has signed)
// The wallet doesn't call either yet. It only says what it would ask.
const BASE58 = /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const BECH32 = /^(bc1)([qp])[02-9ac-hj-np-z]{38,58}$/;

export const SOURCES = {
  bitcoin: { name: 'mempool.space', url: 'https://mempool.space/api/address/', reads: 'how many times the address has spent' },
  ethereum: { name: 'a public Ethereum node (publicnode.com)', url: 'https://ethereum-rpc.publicnode.com', reads: 'how many transactions the address has sent' },
};

// { chain, type, verdict: 'exposed' | 'if-spent' | 'unknown', why }
export function classify(input) {
  const a = String(input ?? '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return { chain: 'ethereum', type: 'Ethereum account', verdict: 'if-spent', why: 'An Ethereum account shows its public key with its opening transaction. If it has ever sent anything, the key is visible.' };
  if (/^0x[0-9a-f]{64}$/.test(a)) return { chain: 'nostra', type: 'Nostra address', verdict: 'safe', why: 'This is a Nostra address. Its keys are post-quantum, so a visible key doesn’t help a quantum computer.' };
  const lower = a.toLowerCase(), b = BECH32.exec(lower);
  if (b && (a === lower || a === a.toUpperCase())) {
    if (b[2] === 'p' && lower.length === 62) return { chain: 'bitcoin', type: 'Bitcoin Taproot (bc1p)', verdict: 'exposed', why: 'Taproot addresses hold the public key itself, so it is visible from the moment coins arrive.' };
    if (b[2] === 'q' && lower.length === 42) return { chain: 'bitcoin', type: 'Bitcoin SegWit (bc1q)', verdict: 'if-spent', why: 'The address is a hash of the key. The key becomes visible once coins are spent from it.' };
    if (b[2] === 'q' && lower.length === 62) return { chain: 'bitcoin', type: 'Bitcoin script (bc1q, long)', verdict: 'if-spent', why: 'A script address. Its keys show when it is spent from.' };
  }
  if (BASE58.test(a)) {
    if (a[0] === '1') return { chain: 'bitcoin', type: 'Bitcoin legacy (1…)', verdict: 'if-spent', why: 'The address is a hash of the key. The key becomes visible once coins are spent from it.' };
    return { chain: 'bitcoin', type: 'Bitcoin script (3…)', verdict: 'if-spent', why: 'A script address. Its keys show when it is spent from.' };
  }
  return { chain: '', type: '', verdict: 'unknown', why: 'This doesn’t look like a Bitcoin or Ethereum address.' };
}
