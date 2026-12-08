// Fee choice. Fees are priced by size: a node takes at least 0.0001 coins for each 1,000 bytes (the node's `feePerKB`),
// and blocks take the best fee per byte first when they're full (chain/queue.js), so a bigger fee is picked sooner.
// Every fee goes to the miner. Normal is the lowest fee for the payment's size. Fast is three times that, or more
// when many payments are waiting.
export const FEE_PER_KB = 10_000n; // the chain's lowest, in units for each 1,000 bytes
// The node reports its own price per 1,000 bytes. A node can't ask for less than the chain's lowest, and the wallet
// never pays more than ten times it, whatever a node says, so a wrong or hostile node can't run the fee up.
export const MAX_PER_KB = FEE_PER_KB * 10n;
export function nodePerKB(reported) {
  let v;
  try { v = BigInt(reported ?? FEE_PER_KB); } catch { return FEE_PER_KB; }
  return v < FEE_PER_KB ? FEE_PER_KB : v > MAX_PER_KB ? MAX_PER_KB : v;
}

// Sizes of each form, in bytes (see chain/payment.js).
export const SIZES = { payment: 13_210, shortPayment: 11_258, keyChange: 13_206, firstKeyChange: 15_158 };

// The lowest fee for `size` bytes, rounded up to a whole unit.
export const feeFor = (size, perKB = FEE_PER_KB) => (BigInt(size) * BigInt(perKB) + 999n) / 1000n;

// The size of the next payment: the short form once the chain keeps the account's keys.
export const paymentSize = account => (account?.keysStored || account?.generation > 0 ? SIZES.shortPayment : SIZES.payment);

// `minFee` is the node's lowest fee, or pass { size, perKB } to price a payment of that size.
export function feeOptions(minFee, waiting = 0) {
  const min = typeof minFee === 'object' && minFee !== null ? feeFor(minFee.size, minFee.perKB) : BigInt(minFee);
  const fast = min * (waiting > 200 ? 10n : 3n);
  return { normal: min, fast };
}
export const totalCost = (amount, fee) => BigInt(amount) + BigInt(fee);
