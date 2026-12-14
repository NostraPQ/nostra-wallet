// Proof that the person writing over a locked wallet file holds that wallet. The desktop app keeps the file on disk
// and writes over it only for the same wallet (a new password, its own words restored), and only with this proof:
// an ML-DSA-65 signature by the wallet's FIRST keys (whose fingerprint is its address) over the address and the new
// file's locked part. So a program that isn't the wallet's own window can't swap the file for another, even one that
// names the same address. The keys never leave the key worker; only the public keys and the signature are sent.
import { ml_dsa65 } from '../../../clavis/vendor/post-quantum/ml-dsa.js';
import { sha256 } from '../../../clavis/vendor/hashes/sha2.js';
import { fromHex, toHex } from '../../../chain/bytes.js';
import { addressOf } from '../../../chain/payment.js';

const enc = new TextEncoder();
export const fileProofMessage = (address, data) => enc.encode(`Nostra wallet file replace v1\n${address}\n${toHex(sha256(enc.encode(String(data))))}`);

// `keys`: the wallet's first keys (generation 0, account I).
export const makeFileProof = (keys, address, data) => ({
  lattice: toHex(keys.lattice.publicKey),
  hash: toHex(keys.hash.publicKey),
  signature: toHex(ml_dsa65.sign(fileProofMessage(address, data), keys.lattice.secretKey)),
});

// True only when the keys are the address's own and the signature covers this address and this locked part.
export function checkFileProof(proof, address, data) {
  try {
    const lattice = fromHex(String(proof?.lattice ?? ''), 1952), hash = fromHex(String(proof?.hash ?? ''), 32);
    if (addressOf(lattice, hash) !== address) return false;
    return ml_dsa65.verify(fromHex(String(proof?.signature ?? '')), fileProofMessage(address, data), lattice);
  } catch { return false; }
}
