// Fee choice. Fees are priced by size: a node takes at least its network's lowest for each 1,000 bytes (the node's `feePerKB`),
// and blocks take the best fee per byte first when they're full (chain/queue.js), so a bigger fee is picked sooner.
// Every fee goes to the miner. Normal is the lowest fee for the payment's size. Fast is three times that, or more
// when many payments are waiting.
export const FEE_PER_KB = 10_000n; // the chain's lowest, in units for each 1,000 bytes
// The node reports its own price per 1,000 bytes. A node can't ask for less than its network's lowest (`lowest`,
// from core/networks.js), and the wallet never pays more than ten times it, whatever a node says, so a wrong or
// hostile node can't run the fee up.
export const MAX_PER_KB = FEE_PER_KB * 10n;
export function nodePerKB(reported, lowest = FEE_PER_KB) {
  const floor = BigInt(lowest), most = floor * 10n;
  let v;
  try { v = BigInt(reported ?? floor); } catch { return floor; }
  return v < floor ? floor : v > most ? most : v;
}

// Sizes of each form, in bytes (see chain/payment.js).
export const SIZES = { payment: 13_210, shortPayment: 11_258, keyChange: 13_206, firstKeyChange: 15_158 };

// The lowest fee for `size` bytes, rounded up to a whole unit.
export const feeFor = (size, perKB = FEE_PER_KB) => (BigInt(size) * BigInt(perKB) + 999n) / 1000n;

// The size of the next payment: the short form once the chain keeps the account's keys.
export const paymentSize = account => (account?.keysStored || account?.generation > 0 ? SIZES.shortPayment : SIZES.payment);

// `minFee` is the node's lowest fee, or pass { size, perKB } to price a payment of that size.
// How many times the lowest fee Fast pays: three, or ten when more than 200 payments are waiting.
export const fastTimes = (waiting = 0) => (Number(waiting) > 200 ? 10n : 3n);
export function feeOptions(minFee, waiting = 0) {
  const min = typeof minFee === 'object' && minFee !== null ? feeFor(minFee.size, minFee.perKB) : BigInt(minFee);
  const fast = min * fastTimes(waiting);
  return { normal: min, fast };
}
export const totalCost = (amount, fee) => BigInt(amount) + BigInt(fee);
