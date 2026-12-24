// What the wallet doesn't take on a node's word (a private report, 15 Dec 2026; the terminal wallet does the same since 1.0.2).
// Before a payment is signed, the node says the newest block and the account's next counter (its payment number). A node
// that lied about both could get a payment signed that waits for ever and goes in later, after a new one: the same person
// paid twice. So:
//   heightProblem  a height the clock can't explain is refused: the payment's last block comes from it
//   ownNode        a node on this computer is the person's own; a node on another computer must prove the counter
//   proveCounter   the proof: this account's payment with the counter before, its own signed bytes checked on this device
//   checkEarlier   every payment this wallet signed is kept until it surely can't go in any more; one the node doesn't have may
//                  still go in, so a new payment with another counter waits for the person's answer. Same counter: only one
//                  can go in. "It's in a block" is only the node's word too: paying the same again asks first.
// Everything here is plain logic with the node and the key worker passed in, so the tests run it with a lying node.

// The highest block a chain can honestly be at by the clock: every block since its start at up to 1.5 times the planned
// speed, plus a day of blocks. The same as highestBelievable in the chain's rules.js since 1.0.2. The mainnet ran 1.2 times
// the planned speed on its first day.
export const FASTEST = 1.5;
// Counted from the network's anchor when it has one (a real block known when this version was made: core/networks.js), so
// the room above the real height doesn't grow with the chain's age: about a day plus half the time since the anchor,
// where counting from the start gave half the chain's whole age (a private report, 20 Dec 2026).
export const highestBelievable = (network, now = Date.now() / 1000) => {
  const from = network.anchor && network.anchor.time <= now ? network.anchor : { height: 0, time: network.start };
  return from.height + Math.ceil((Math.max(0, now - from.time) / network.blockSeconds) * FASTEST) + Math.ceil(86_400 / network.blockSeconds);
};

// The height the chain has surely passed by now, by this device's clock: the planned pace since the anchor, less a day. A
// payment's last block comes from the node's height when it was signed, so a node that ran ahead then can't call it over early.
export const sureHeight = (network, now = Date.now() / 1000) => {
  const from = network.anchor && network.anchor.time <= now ? network.anchor : { height: 0, time: network.start };
  return from.height + Math.floor(Math.max(0, now - from.time) / network.blockSeconds) - Math.ceil(86_400 / network.blockSeconds);
};

// A node that stopped more than a day behind the planned chain. A payment gets its last block from the node's height, so one signed
// there can be out of date already and never arrive. Answers the height the chain should have passed, or 0. Only for the mainnet:
// the testnet's own blocks can be hours apart, so there it would say nothing about the node. The chain itself can be slow too, so
// the Send dialog asks, it doesn't refuse.
export function farBehind(network, height, now = Date.now() / 1000) {
  const h = Number(height), sure = network?.anchor && network.kind === 'main' ? sureHeight(network, now) : 0;
  return Number.isSafeInteger(h) && h > 0 && h < sure ? sure : 0;
}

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
export const CHANGE_WAITS = 'A key change from this account is waiting for a block. Nothing was signed. Send after the next block, in about a minute.';
export const generationProblem = (says, shows) => `The node says this account has changed its keys ${says === 1 ? 'once' : `${says} times`}, but its newest payment shows ${shows === null ? 'something else' : shows === 1 ? 'one key change' : shows ? `${shows} key changes` : 'none'}. Nothing was signed. Try again in a few minutes. If it stays, write to help@nostra.sh.`;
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
// signatures on this device; `ownKeys(view)` asks the key worker whether keys the node gave are this wallet's own, of any
// generation up to the account's, or up to the one given (`ownKeys(view, upTo)`).
// The key generation to sign with comes from the node as well (the terminal wallet's rule since 1.2.4): it must be the one the proof
// shows, the generation whose keys signed it, one more if the proof is a key change. Else a node could get a payment signed with
// later keys, which would wait for a key change.
export async function proveCounter({ account, address, node, verify, ownKeys, anchor = null }) {
  const { problem, next, before, anchor: own } = proofOf(account, address, anchor);
  if (problem) throw final(problem);
  const says = Number(account.generation ?? 0);
  if (next === 0n) { if (says !== 0) throw final(generationProblem(says, 0)); return; } // never sent anything, so its keys never changed
  if (before) {
    if (before.kind === 'keyChange' && !before.height) throw new Error(CHANGE_WAITS); // the count goes up with the block
    let s;
    try { s = await node.signed(before.id); } catch { throw new Error(CANT_ASK); } // a 404 too: the payment may just have left the queue
    const view = await Promise.resolve().then(() => verify(s?.payment, s?.keys)).catch(() => null);
    const mine = view?.keysFrom === 'node' && view.lattice?.valid && view.hash?.valid ? await Promise.resolve().then(() => ownKeys(view)).catch(() => false) : false;
    if (proves(view, { address, counter: next - 1n, id: before.id, ownKeys: mine })) {
      const change = view.kind === 'keyChange' ? 1 : 0, signedWith = says - change; // the generation that must have signed the proof
      if (view.keysFrom !== 'node') { if (signedWith !== 0) throw final(generationProblem(says, change)); return; } // the address's own first keys
      const upTo = async g => g >= 0 && Boolean(await Promise.resolve().then(() => ownKeys(view, g)).catch(() => false));
      if (!await upTo(signedWith) || await upTo(signedWith - 1)) throw final(generationProblem(says, null)); // exactly that one, no earlier
      return;
    }
    throw final(counterProblem(next));
  }
  if (own && own.generation !== undefined && own.generation !== says) throw final(generationProblem(says, own.generation));
  if (own) return; // this wallet's own payment with that counter, which the node showed in a block when it was last asked
  throw final(NO_PROOF);
}

// --- Signed payments, kept ---------------------------------------------------------------------------------------------
// What a kept payment holds: what it pays and its signed bytes. Nothing secret: the node has the same once it is sent.
// A payment's signed bytes are up to 13 KB (26 KB as hex), and the desktop app takes files of up to 1 MB: 30 fit. Past that
// the oldest keep only what they paid (no "send again" for those), first the ones a node showed in a block.
export const MAX_KEPT = 30, MAX_NOTED = 300;
// How long a payment is kept when only a node on another computer can say what became of it: a payment is signed for about a
// day of blocks, and three days leave room for a slow chain (the terminal wallet's rule since 1.2.4).
export const KEPT_FOR = 3 * 86_400;
const HEX64 = /^[0-9a-f]{64}$/, ADDRESS = /^0x[0-9a-f]{64}$/, UNITS = /^\d{1,20}$/;
export const sentEntry = ({ network, from, id, nonce, expires, to, amount, fee, hex, generation }) =>
  ({ ...(Number.isSafeInteger(generation) && { generation }), network, from, id, nonce: String(nonce), expires: Number(expires) || 0, to, amount: String(amount), fee: String(fee), hex, at: Math.floor(Date.now() / 1000) });
export const cleanSent = list => (Array.isArray(list) ? list.filter(p => p && HEX64.test(p.id ?? '') && (p.hex === undefined || (typeof p.hex === 'string' && /^[0-9a-f]+$/.test(p.hex)))
  && typeof p.network === 'string' && ADDRESS.test(p.from ?? '') && ADDRESS.test(p.to ?? '') && UNITS.test(String(p.nonce)) && UNITS.test(String(p.amount))
  && UNITS.test(String(p.fee)) && Number.isSafeInteger(p.at ?? 0)) : []);
const bare = ({ hex, ...rest }) => rest;
// The list with this payment in it once (the newest copy). Past MAX_KEPT the oldest lose their bytes, never the new one.
export function keepSigned(list, entry) {
  const all = [...cleanSent(list).filter(p => p.id !== entry.id), entry].slice(-MAX_NOTED), full = all.filter(p => p.hex && p !== entry);
  const strip = new Set([...full.filter(p => p.inBlock), ...full.filter(p => !p.inBlock)].slice(0, Math.max(0, full.length + 1 - MAX_KEPT)));
  return all.map(p => (strip.has(p) ? bare(p) : p));
}
// The list as it is now (read again just before writing), with these payments' fate written in: `done` ids leave, `marks`
// ([id, block]) are in a block by the node's word, `unmark` ids no longer are. Anything added meanwhile (another tab) stays.
export function settle(list, { done = [], marks = [], unmark = [] }) {
  const gone = new Set(done), at = new Map(marks), off = new Set(unmark);
  return cleanSent(list).filter(p => !gone.has(p.id))
    .map(p => (at.has(p.id) ? { ...p, inBlock: at.get(p.id) } : off.has(p.id) ? (({ inBlock, ...rest }) => rest)(p) : p));
}
// This account's anchor on a network: its newest kept payment that the node showed in a block.
export const anchorOf = (list, network, address) => cleanSent(list).filter(p => p.inBlock && p.network === network && p.from === address)
  .reduce((a, p) => (!a || BigInt(p.nonce) > BigInt(a.nonce) ? p : a), null);

// This account's kept payments on one network, sorted by what the node says:
//   in a block   the newest one stays as the anchor (its counter proves the next one). One seen there for the first time is
//                `landed`: shown, since the node may have said otherwise when it was sent
//   waiting      the node has it: shown, on its way. One whose counter isn't below the node's next one doesn't add up (an
//                honest node counts its waiting payments in the next counter), so it counts as one that may go in
//   used         another payment of this account, signatures checked, has its counter and is in a block: only one of the two
//                can ever go in
//   lost         the node doesn't have it, or couldn't be asked, or its numbers don't add up: it may still go in
// Each lost payment says why: 'missing' (the node doesn't have it), 'unasked' or 'odd'.
//
// On a node on this computer (`own`) the first and third are settled and leave the list. A node on another computer can say
// "in a block" of a payment it keeps back, and give it to the network later: a second payment for the same thing would then
// be paid as well (a private report, 20 Dec 2026). So with such a node every payment stays until its last block is past by
// the node's height AND by the planned pace (`sure`) AND KEPT_FOR has passed on this device's clock. Until then `said` names the ones that are paid, on their
// way or replaced by the node's word alone, and the Send dialog asks before the same address is paid the same amount again.
// `node.payment(id)` gives a payment and throws with status 404 if the node has none; `node.signed(id)` its signed bytes.
const ASK_AGAIN = 20, AT_ONCE = 6;
export async function checkEarlier({ kept, network, address, account, node, verify, ownKeys, own = false, height = 0, sure = Infinity, now = Date.now() / 1000 }) {
  const next = BigInt(account.nextNonce), done = [], inBlock = [], waiting = [], lost = [], used = [], blocks = new Map();
  const mine = cleanSent(kept).filter(p => p.network === network && p.from === address);
  const over = p => !own && p.expires > 0 && Number(height) > p.expires && sure > p.expires && now - (p.at ?? 0) > KEPT_FOR;
  // Those the node already showed in a block are asked about again, the newest few of them: a wallet that sends a lot stays quick.
  const again = new Set(mine.filter(p => p.inBlock).slice(-ASK_AGAIN)), answers = new Map(), ask = mine.filter(p => !p.inBlock || (again.has(p) && !over(p)));
  const look = id => Promise.resolve().then(() => node.payment(id)).then(v => v, e => (e?.status === 404 ? null : undefined));
  for (let i = 0; i < ask.length; i += AT_ONCE) await Promise.all(ask.slice(i, i + AT_ONCE).map(async p => answers.set(p, await look(p.id))));
  // Another payment of this account with p's counter, in a block, whose own signed bytes check out.
  const usedBy = async p => {
    const q = (account.payments ?? []).find(x => x?.height && x.from === address && String(x.nonce) === p.nonce && x.id !== p.id && HEX64.test(x.id ?? ''));
    if (!q) return false;
    const s = await node.signed(q.id);
    const view = await verify(s?.payment, s?.keys);
    const known = view?.keysFrom === 'node' && view.lattice?.valid && view.hash?.valid ? await ownKeys(view) : false;
    return proves(view, { address, counter: p.nonce, id: q.id, ownKeys: known });
  };
  const below = p => BigInt(p.nonce) < next;
  for (const p of mine) {
    const seen = answers.get(p);
    if (over(p)) { // it can't go in any more; one that did go in may still prove the next counter
      if (p.inBlock || (seen?.id === p.id && seen.height && below(p))) inBlock.push(p); else done.push(p.id);
      continue;
    }
    if (p.inBlock && seen === undefined && !own) { inBlock.push(p); continue; } // not asked again, or no answer: what the node said before
    const same = seen && seen.id === p.id;
    if (same && !below(p)) { lost.push({ ...p, why: 'odd' }); continue; }
    if (same && seen.height) { if (Number.isSafeInteger(seen.height)) blocks.set(p.id, seen.height); inBlock.push(p); continue; }
    if (same) { waiting.push(p); continue; }
    if (seen === null && await usedBy(p).catch(() => false)) { used.push(p); continue; }
    lost.push({ ...p, why: seen === undefined ? 'unasked' : 'missing' });
  }
  // A lost payment with the counter of another of this wallet's own payments that is in a block: only one of the two can go in.
  const twin = p => inBlock.some(q => q.nonce === p.nonce && q.id !== p.id);
  used.push(...lost.filter(twin));
  lost.splice(0, lost.length, ...lost.filter(p => !twin(p)));
  const newest = inBlock.reduce((a, p) => (!a || BigInt(p.nonce) > BigInt(a.nonce) ? p : a), null);
  if (own) done.push(...used.map(p => p.id));
  for (const p of inBlock) if (p !== newest && (own || over(p))) done.push(p.id); // the newest stays: it proves the next counter
  const block = p => blocks.get(p.id) ?? (Number.isSafeInteger(p.inBlock) ? p.inBlock : 0), marks = inBlock.filter(p => !done.includes(p.id)).map(p => [p.id, block(p) || true]);
  return {
    done, anchor: newest, marks: marks.filter(([id, at]) => mine.find(p => p.id === id).inBlock !== at),
    unmark: [...lost, ...waiting, ...used].filter(p => p.inBlock).map(p => p.id),
    waiting, lost, landed: inBlock.filter(p => !p.inBlock && !over(p)),
    said: own ? [] : [...inBlock.filter(p => !over(p)).map(p => ({ ...p, word: 'block', block: block(p) })), ...waiting.map(p => ({ ...p, word: 'waiting' })), ...used.map(p => ({ ...p, word: 'used' }))]
      .sort((a, b) => (a.at ?? 0) - (b.at ?? 0)),
    risky: lost.filter(p => BigInt(p.nonce) !== next), // a new payment wouldn't exclude these: both could be paid
    replaced: lost.filter(p => BigInt(p.nonce) === next), // the same counter: only one of the two can go in
  };
}

// What this wallet already sent to `to` and only the node's word settles: `same` amounts (paying again asks first) and others.
export function paidBefore(said, to, amount) {
  const before = said.filter(p => p.to === to), is = p => BigInt(p.amount) === BigInt(amount);
  return { same: before.filter(is), other: before.filter(p => !is(p)) };
}
