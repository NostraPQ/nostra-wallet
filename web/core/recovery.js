// Inheritance and recovery. NEEDS CHAIN SUPPORT (docs/quantus-fork-plan.md, phase 3): the owner names a backup
// address and a waiting time, signed with both keys. If the account doesn't move for that long, the backup can
// claim it, and any move by the owner resets the clock. This is the wallet's half; nothing is sent yet.
//
// Proposed request, signed by BOTH current keys:
//   "Nostra recovery v1\n" network "\n" | address 32 | backup address 32 | waiting days 4 | counter 8
import { ml_dsa65 } from '../../../clavis/vendor/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '../../../clavis/vendor/post-quantum/slh-dsa.js';
import { decodeAddress } from '../../../chain/address.js';
import { concat, fromHex, fromNumber, text, toHex } from '../../../chain/bytes.js';
import { addressProblem } from './money.js';

export const WAITS = [90, 180, 365, 730]; // days

export function recoveryMessage({ network, address, backup, days, nonce }) {
  return concat(text(`Nostra recovery v1\n${network}\n`), decodeAddress(address), decodeAddress(backup), fromNumber(days, 4), fromNumber(nonce, 8));
}

export function prepareRecovery({ keys, address, backup, days, network, nonce }) {
  const problem = addressProblem(backup);
  if (problem) throw new Error(problem);
  if (backup === address) throw new Error('The backup must be a different address from this one.');
  if (!WAITS.includes(Number(days))) throw new Error('Pick one of the waiting times.');
  const message = recoveryMessage({ network, address, backup, days: Number(days), nonce: BigInt(nonce) });
  return {
    address, backup, days: Number(days), message: toHex(message),
    latticeSignature: toHex(ml_dsa65.sign(message, keys.lattice.secretKey)),
    hashSignature: toHex(slh_dsa_sha2_128s.sign(message, keys.hash.secretKey)),
  };
}

export const checkRecovery = (request, keys) => {
  const m = fromHex(request.message);
  return ml_dsa65.verify(fromHex(request.latticeSignature), m, keys.lattice.publicKey) && slh_dsa_sha2_128s.verify(fromHex(request.hashSignature), m, keys.hash.publicKey);
};
