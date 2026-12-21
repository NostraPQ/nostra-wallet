// What the wallet doesn't take on a node's word (a private report, 15 Dec 2026; the terminal wallet does the same since 1.0.2).
// Before a payment is signed, the node says the newest block and the account's next counter (its payment number). A node
// that lied about both could get a payment signed that waits for ever and goes in later, after a new one: the same person
// paid twice. So:
//   heightProblem  a height the clock can't explain is refused: the payment's last block comes from it
//   ownNode        a node on this computer is the person's own; a node on another computer must prove the counter
//   proveCounter   the proof: this account's payment with the counter before, its own signed bytes checked on this device
//   checkEarlier   every payment this wallet signed is kept until it is in a block; one the node doesn't have may still go in,
//                  so a new payment with another counter waits for the person's answer. Same counter: only one can go in.
// Everything here is plain logic with the node and the key worker passed in, so the tests run it with a lying node.

// The highest block a chain can honestly be at by the clock: every block since its start at up to 1.5 times the planned
// speed, plus a day of blocks. The same as highestBelievable in the chain's rules.js since 1.0.2. The mainnet ran 1.2 times
// the planned speed on its first day.
export const FASTEST = 1.5;
// Counted from the network's anchor when it has one (a real block known when this version was made: core/networks.js), so
// the room above the real height doesn't grow with the chain's age: about a day plus half the time since the anchor,
// where counting from the start gave half the chain's whole age (report CL-13, 20 Dec 2026).
export const highestBelievable = (network, now = Date.now() / 1000) => {
  const from = network.anchor && network.anchor.time <= now ? network.anchor : { height: 0, time: network.start };
  return from.height + Math.ceil((Math.max(0, now - from.time) / network.blockSeconds) * FASTEST) + Math.ceil(86_400 / network.blockSeconds);
};

export function heightProblem(network, height, now = Date.now() / 1000) {
  const h = Number(height);
  if (!Number.isSafeInteger(h) || h <= 0) return 'The node hasn’t said its newest block yet. Nothing was signed. Try again in a moment.';
  if (!network?.start || !network?.blockSeconds) return 'This wallet doesn’t know when this network started, so it can’t check the node’s newest block. Nothing was signed.';
  const most = highestBelievable(network, now);
  return h > most ? `The node says the chain is at block ${h.toLocaleString('en-GB')}, but it can’t be past about block ${most.toLocaleString('en-GB')} yet. Nothing was signed.` : null;
}

// A node on this computer, by its address: the person's own. Anything else (or an address that can't be read) is not.
export function ownNode(address) {
  try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(address).hostname); } catch { return false; }
}

// Errors: `final` ones mean the node's answer doesn't add up (no "Try again"); the others, that it couldn't be asked.
const final = text => Object.assign(new Error(text), { final: true });
export const CANT_ASK = 'This wallet couldn’t check this account’s payment number with the node just now. Nothing was signed. Try again in a minute.';
export const counterProblem = next => `The node says this account’s next payment number is ${next}, but its proof, payment ${BigInt(next) - 1n} of this account, doesn’t check out. A wrong number can let a payment go in twice, so nothing was signed.`;
export const NO_PROOF = 'This wallet checks each payment’s number against this account’s last payment, and the node didn’t show that one: it lists only the newest 50 payments in and out. Nothing was signed. If many payments came in since your last one, write to help@nostra.sh.';

// A payment proves a counter if it is the very payment asked for, this account's, with that counter, and both signatures
// check out on this device with keys tied to the address: carried in the payment, making the address, or (after a key
// change) keys the key worker confirms are this wallet's own (`ownKeys`).
export const proves = (view, { address, counter, id, ownKeys = false }) => Boolean(view && view.id === id && view.from === address
  && String(view.nonce) === String(counter) && view.lattice?.valid && view.hash?.valid
  && (view.keysFrom === 'payment' || view.keysFrom === 'address' || (view.keysFrom === 'node' && ownKeys)));

// The payment that proves the next counter: this account's payment with the counter before it. From the node's list (its
// newest 50 payments, in and out), else the node's `lastSent` (if it gives one), else this wallet's own last payment in a
// block (`anchor`, from the kept list). Counter 0 needs no proof.
export function proofOf(account, address, anchor = null) {
  let next;
  try { next = BigInt(account?.nextNonce ?? -1); } catch { next = -1n; }
  if (next < 0n) return { problem: 'The node didn’t say this account’s next payment number. Nothing was signed.' };
  if (next === 0n) return { next, before: null, anchor: null };
  const want = String(next - 1n), mineAt = p => p?.from === address && String(p?.nonce) === want && /^[0-9a-f]{64}$/.test(p?.id ?? '');
  const before = (account.payments ?? []).find(mineAt) ?? (mineAt(account.lastSent) ? account.lastSent : null);
  return { next, before: before ?? null, anchor: anchor && anchor.from === address && anchor.nonce === want ? anchor : null };
}

// Proves the account's next counter, or throws. `node.signed(id)` gives { payment, keys }; `verify(hex, keys)` checks both
// signatures on this device; `ownKeys(view)` asks the key worker whether keys the node gave are this wallet's own.
export async function proveCounter({ account, address, node, verify, ownKeys, anchor = null }) {
  const { problem, next, before, anchor: own } = proofOf(account, address, anchor);
  if (problem) throw final(problem);
  if (next === 0n) return;
  if (before) {
    let s;
    try { s = await node.signed(before.id); } catch { throw new Error(CANT_ASK); } // a 404 too: the payment may just have left the queue
    const view = await Promise.resolve().then(() => verify(s?.payment, s?.keys)).catch(() => null);
    const mine = view?.keysFrom === 'node' ? await Promise.resolve().then(() => ownKeys(view)).catch(() => false) : false;
    if (proves(view, { address, counter: next - 1n, id: before.id, ownKeys: mine })) return;
    throw final(counterProblem(next));
  }
  if (own) return; // this wallet's own payment with that counter, which the node showed in a block when it was last asked
  throw final(NO_PROOF);
}

// --- Signed payments, kept ---------------------------------------------------------------------------------------------
// What a kept payment holds: what it pays and its signed bytes. Nothing secret: the node has the same once it is sent.
// A payment's signed bytes are up to 13 KB (26 KB as hex), and the desktop app takes files of up to 1 MB: 30 fit. Payments
// leave the list once they are in a block (the newest of those stays as this account's anchor), and a node holds at most 10
// waiting payments of one account, so 30 is plenty.
export const MAX_KEPT = 30;
const HEX64 = /^[0-9a-f]{64}$/, ADDRESS = /^0x[0-9a-f]{64}$/, UNITS = /^\d{1,20}$/;
export const sentEntry = ({ network, from, id, nonce, expires, to, amount, fee, hex }) =>
  ({ network, from, id, nonce: String(nonce), expires: Number(expires) || 0, to, amount: String(amount), fee: String(fee), hex, at: Math.floor(Date.now() / 1000) });
export const cleanSent = list => (Array.isArray(list) ? list.filter(p => p && HEX64.test(p.id ?? '') && typeof p.hex === 'string' && /^[0-9a-f]+$/.test(p.hex)
  && typeof p.network === 'string' && ADDRESS.test(p.from ?? '') && ADDRESS.test(p.to ?? '') && UNITS.test(String(p.nonce)) && UNITS.test(String(p.amount))
  && UNITS.test(String(p.fee)) && Number.isSafeInteger(p.at ?? 0)) : []);
// The list with this payment in it once (the newest copy), the oldest dropped past MAX_KEPT.
export const keepSigned = (list, entry) => [...cleanSent(list).filter(p => p.id !== entry.id), entry].slice(-MAX_KEPT);
// The list as it is now (read again just before writing), with these payments' fate written in: `done` ids leave, `anchors`
// stay, marked as in a block. Anything added meanwhile (another tab) stays as it is.
export const settle = (list, { done = [], anchors = [], unmark = [] }) => cleanSent(list).filter(p => !done.includes(p.id))
  .map(p => (anchors.includes(p.id) ? { ...p, inBlock: true } : unmark.includes(p.id) ? (({ inBlock, ...rest }) => rest)(p) : p));
// This account's anchor on a network: its newest kept payment that the node showed in a block.
export const anchorOf = (list, network, address) => cleanSent(list).filter(p => p.inBlock && p.network === network && p.from === address)
  .reduce((a, p) => (!a || BigInt(p.nonce) > BigInt(a.nonce) ? p : a), null);

// This account's kept payments on one network, sorted by what the node says:
//   in a block   done; the newest one stays as the anchor (its counter proves the next one). One seen there for the first
//                time is `landed`: shown as paid, since the node may have said otherwise when it was sent
//   waiting      the node has it: shown, on its way. One whose counter isn't below the node's next one doesn't add up (an
//                honest node counts its waiting payments in the next counter), so it counts as one that may go in
//   used         another payment of this account, signatures checked, is in a block with its counter: it can never go in
//   lost         the node doesn't have it, or couldn't be asked, or its numbers don't add up: it may still go in. Unless
//                another kept payment of this account with the same counter is in a block: both are this wallet's own
//                signed bytes with one counter, so only one of the two can ever go in, whatever the node says.
// A payment the node says is waiting or in a block must have a counter below the node's next one (an honest node counts
// both); one that doesn't adds up as lost. Each lost payment says why: 'missing' (the node doesn't have it) or 'odd'.
// `node.payment(id)` gives a payment and throws with status 404 if the node has none; `node.signed(id)` its signed bytes.
export async function checkEarlier({ kept, network, address, account, node, verify, ownKeys }) {
  const next = BigInt(account.nextNonce);
  const mine = cleanSent(kept).filter(p => p.network === network && p.from === address), done = [], inBlock = [], waiting = [], lost = [];
  const look = id => Promise.resolve().then(() => node.payment(id)).then(v => v, e => (e?.status === 404 ? null : undefined));
  // Another payment of this account with p's counter, in a block, whose own signed bytes check out.
  const usedBy = async p => {
    const q = (account.payments ?? []).find(x => x?.height && x.from === address && String(x.nonce) === p.nonce && x.id !== p.id && HEX64.test(x.id ?? ''));
    if (!q) return false;
    const s = await node.signed(q.id);
    const view = await verify(s?.payment, s?.keys);
    const own = view?.keysFrom === 'node' ? await ownKeys(view) : false;
    return proves(view, { address, counter: p.nonce, id: q.id, ownKeys: own });
  };
  const below = p => BigInt(p.nonce) < next;
  for (const p of mine) {
    const seen = await look(p.id);
    if (seen && seen.id === p.id && seen.height) { (below(p) ? inBlock : lost).push(below(p) ? p : { ...p, why: 'odd' }); continue; }
    if (seen && seen.id === p.id) { (below(p) ? waiting : lost).push(below(p) ? p : { ...p, why: 'odd' }); continue; }
    if (seen === null && await usedBy(p).catch(() => false)) { done.push(p.id); continue; }
    lost.push({ ...p, why: 'missing' });
  }
  // A lost payment whose counter one of this wallet's own kept payments took in a block can never go in.
  const twin = p => inBlock.some(q => q.nonce === p.nonce && q.id !== p.id);
  for (const p of lost.filter(twin)) done.push(p.id);
  lost.splice(0, lost.length, ...lost.filter(p => !twin(p)));
  const newest = inBlock.reduce((a, p) => (!a || BigInt(p.nonce) > BigInt(a.nonce) ? p : a), null);
  for (const p of inBlock) if (p !== newest) done.push(p.id);
  return {
    done, anchor: newest, anchors: newest ? [newest.id] : [], unmark: lost.filter(p => p.inBlock).map(p => p.id), waiting, lost, landed: inBlock.filter(p => !p.inBlock),
    risky: lost.filter(p => BigInt(p.nonce) !== next), // a new payment wouldn't exclude these: both could be paid
    replaced: lost.filter(p => BigInt(p.nonce) === next), // the same counter: only one of the two can go in
  };
}
