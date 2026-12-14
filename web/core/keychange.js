// Changing keys while keeping the address. The chain keeps each account's current keys, and a key change, signed
// by BOTH current keys, swaps them for the next generation made from the same 24 words. The old keys stop working
// from the block that includes it. See chain/payment.js for the byte form:
//   "Nostra key change v1\n" network "\n" genesis id 32 | version | from 32 (or the current keys, if the chain doesn't
//   keep them yet) | old generation 4 | new ML-DSA key 1952 | new SLH-DSA key 32 | fee 8 | counter 8 | expires 4
import { ml_dsa65 } from '../../../clavis/vendor/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '../../../clavis/vendor/post-quantum/slh-dsa.js';
import { toHex } from '../../../chain/bytes.js';
import { decodePayment, messageOf, signKeyChange } from '../../../chain/payment.js';
import { FEE_PER_KB, feeFor, SIZES } from './fees.js';
import { keysFor, wipeKeys } from './phrase.js';

// The lowest fee for a key change, priced by its size like every payment, at its network's lowest per 1,000 bytes
// (`perKB`: the network's `feePerKB` from core/networks.js; the mainnet's is ten times the testnet's).
export const keyChangeFee = (keysStored, perKB = FEE_PER_KB) => feeFor(keysStored ? SIZES.keyChange : SIZES.firstKeyChange, perKB);

// The exact bytes both signatures cover.
// `network` is the network's name, or { name, genesis } to name its first block too (core/networks.js).
const named = network => (typeof network === 'string' ? { name: network } : network);
export const keyChangeMessage = (bytes, network) => messageOf(bytes, named(network));

// Builds and signs the request. `entropy` is the wallet's 24-word secret; the new keys come from the same words.
// `keysStored` comes from the node's account route: if the chain doesn't keep the keys yet, the change carries them.
// `expires` is the last block it may go into (0: never); pass the node's height plus about a day of blocks.
export function prepareKeyChange({ entropy, generation, address, network, nonce, keysStored = generation > 0, fee = keyChangeFee(keysStored, network?.feePerKB), expires = 0 }) {
  const current = keysFor(entropy, generation);
  const next = keysFor(entropy, generation + 1);
  // The secret halves of both key pairs are zeroed as soon as the request is signed.
  try {
    const on = named(network);
    const bytes = signKeyChange(current, { next, generation, fee: BigInt(fee), nonce: BigInt(nonce), expires, ...(keysStored && { from: address }) }, on);
    const change = decodePayment(bytes, on);
    if (change.from !== address) throw new Error('These keys don’t belong to this address.');
    return {
      address,
      from: generation,
      to: generation + 1,
      id: change.id,
      hex: toHex(bytes), // send this with node.changeKeys
      fee: String(fee),
      message: toHex(keyChangeMessage(bytes, network)),
      latticeSignature: toHex(change.latticeSignature),
      hashSignature: toHex(change.hashSignature),
      newLatticeKey: toHex(next.lattice.publicKey),
      newHashKey: toHex(next.hash.publicKey),
    };
  } finally { wipeKeys(current); wipeKeys(next); }
}

export function checkKeyChange(request, oldKeys) {
  const message = Uint8Array.from(request.message.match(/../g), h => parseInt(h, 16));
  const sig = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
  return ml_dsa65.verify(sig(request.latticeSignature), message, oldKeys.lattice.publicKey)
    && slh_dsa_sha2_128s.verify(sig(request.hashSignature), message, oldKeys.hash.publicKey);
}
