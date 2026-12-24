// The everyday screens: send, receive, history (with charts and the network) and one payment.
import { addressProblem, amountProblem, coins, cut, groups, isAddress, NOTE_MAX, paymentLink, readLink, toUnits } from '../../../core/money.js';
import { addContact, checkRecipient, exportContacts, importContacts, markPaid, nameFor, removeContact, renameContact, searchBook, sortBook } from '../../../core/book.js';
import { cleanLabel, filterPayments, paymentsCsv } from '../../../core/csv.js';
import { fastTimes, feeFor, feeOptions, nodePerKB, paymentSize } from '../../../core/fees.js';
import { signingFields } from '../../../core/node.js';
import { spendable } from '../../../core/history.js';
import { qrSvg } from '../../../core/qr.js';
import { $, $$, commaKey, copyBtn, download, esc, full, icon, kb, modal, nf, toast, typedAmount, when } from '../dom.js';
import { ask, isUnlocked } from '../keys.js';
import { identicon } from '../scene.js';
export { identicon };
import { syncFiles, accountName, amount, cachedAccount, dirIcon, emptyState, explorerAt, faucetHere, go, finalHere, here, isWatch, loadAccount, loading, me, net, netChip, node, onTest, page, saveBook, saveLabels, seasonHere, state, tabs, testTag, NM, tryAgain } from '../state.js';
import { DESKTOP, host } from '../host.js';
import { checkEarlier, cleanSent, farBehind, heightProblem, keepSigned, ownNode, paidBefore, proveCounter, sentEntry, settle, sureHeight } from '../../../core/trust.js';
import { chartsTab, networkTab } from './portfolio.js';

const SIG_BYTES = 3309 + 7856;
// With more than one account, Send and Receive name the account in use, so nobody pays from or shares the wrong one.
const many = () => state.accounts.length > 1;
// Another account of this wallet, by its name: payments between your own accounts say so.
const ownAccount = a => (a && a !== me() ? state.accounts.find(x => x.address === a) : null);
const whoIs = a => (ownAccount(a) ? `Your account ${ownAccount(a).name}` : nameFor(state.book, a));
// An address typed or pasted in capitals is the same address: read it in lower case.
// Addresses this account paid before: from the payments kept on this device, and those the node lists as sent. An address
// that only looks like one of them is a known trap (core/book.js checkRecipient).
let keptTo = { from: '', to: [] };
export const loadPaid = async (again = false) => { const from = me(); if (!again && keptTo.from === from) return; keptTo = { from, to: (await keptSent().catch(() => [])).filter(p => p.from === from).map(p => p.to) }; };
const paidTo = () => [...new Set([...(keptTo.from === me() ? keptTo.to : []), ...(state.accountFor === me() ? state.account?.payments ?? [] : []).filter(p => p.from === me() && p.kind !== 'keyChange').map(p => p.to)])]
  .filter(a => a !== me() && !ownAccount(a));
const checkTo = to => checkRecipient(state.book, to, paidTo());
// A payment that came in from an address made to look like one this account pays: said so in the lists.
const poses = p => p.from !== me() && !ownAccount(p.from) && checkTo(p.from).kind === 'lookalike';
const POSES = 'Look-alike';
const lower = a => { const b = String(a).replace(/\s+/g, ''); return /^0x[0-9a-f]{64}$/i.test(b) ? b.toLowerCase() : a; };
const fromTag = () => (many() ? `<span class="acc-from">From <b>${esc(accountName())}</b></span>` : '');

// --- What the wallet doesn't take on the node's word (core/trust.js) ---------------------------------------------------
// The payments this wallet signed, kept until they surely can't go in any more. Every change reads the list again and runs under a lock,
// so two tabs (or a check still running) never write over each other's payments.
const sentLock = work => (globalThis.navigator?.locks ? navigator.locks.request('nostra-wallet-sent', work) : work());
const keptSent = async () => cleanSent(await host.data('sent'));
const keepSent = entry => sentLock(async () => host.saveData('sent', keepSigned(await keptSent(), entry))).then(() => { loadPaid(true); });
const settleSent = fate => sentLock(async () => host.saveData('sent', settle(await keptSent(), fate)));
// The key worker's side of the checks: both signatures checked here, and whether keys the node gave are this wallet's own.
const checker = acct => ({
  verify: (hex, keys) => ask('verify', { hex, network: net(), keys }),
  ownKeys: (view, upTo = Number(acct.generation ?? 0)) => ask('ownKeys', { lattice: view.lattice.key, hash: view.hash.key, upTo }),
});
// A node on another computer must prove the account's next payment number (core/trust.js proveCounter). A node on this
// computer is the person's own.
const isOwn = at => ownNode(DESKTOP ? state.settings?.node : at.base);
async function proveIt(at, acct, anchor) {
  if (isOwn(at)) return;
  await proveCounter({ account: acct, address: me(), node: at, anchor, ...checker(acct) });
}

// The two signatures as two engraved seals. A seal's rim is microprint, as on a banknote: before signing it repeats
// the scheme's name; once signed it is the signature's own first bytes. The centre carries its numeral, I or II.
const SCHEMES = [['ML-DSA-65', 'Lattice maths, FIPS 204', 'Small and fast, checked by every node.'], ['SLH-DSA-SHA2-128s', 'Hash maths, FIPS 205', 'Stands even if lattices fall. Takes a few seconds.']];
let sealIds = 0;
export function seal(i, sig = null, mode = 'idle') { // mode: idle (not signed yet), busy, done, fail
  const [name, math, line] = SCHEMES[i], id = `sr${++sealIds}`;
  const st = sig ? (sig.valid ? 'done' : 'fail') : mode;
  const rim = sig ? sig.signature.slice(0, 120).replace(/(.{4})/g, '$1 ').trim() : `${name} ${math} `.repeat(3).trim();
  const size = sig ? kb(sig.signature.length / 2) : kb(i ? 7856 : 3309);
  const said = st === 'done' ? `<span class="tag ok">Valid</span>` : st === 'fail' ? `<span class="tag need">${sig ? 'Doesn’t check out' : 'Not signed'}</span>` : st === 'busy' ? '<span class="sub">Signing…</span>' : '';
  return `<figure class="seal ${st}" role="img" aria-label="${esc(`${name} signature, ${st === 'done' ? 'valid' : st === 'fail' && sig ? 'does not check out' : st === 'busy' ? 'signing' : 'not signed yet'}, ${size}`)}">
    <svg viewBox="0 0 120 120" aria-hidden="true"><defs><path id="${id}" d="M60 13a47 47 0 1 1 0 94a47 47 0 1 1 0-94"/></defs>
      <circle class="o" cx="60" cy="60" r="57"/><circle class="o2" cx="60" cy="60" r="54.5"/><circle class="t" cx="60" cy="60" r="41.5"/><circle class="i" cx="60" cy="60" r="38"/>
      <g class="rim"><text><textPath href="#${id}" textLength="292" lengthAdjust="spacingAndGlyphs">${esc(rim)}</textPath></text></g>
      <text class="n" x="60" y="57" text-anchor="middle" dominant-baseline="central">${i ? 'II' : 'I'}</text>
      ${st === 'done' ? '<path class="ok" d="M53 87l4.5 4.5 9.5-10"/>' : st === 'fail' ? '<path class="ok" d="M60 82v5M60 91v.5"/>' : ''}</svg>
    <figcaption><b>${name}</b><span>${math}. ${line}</span><span class="said">${said} <span class="sub">${st === 'idle' ? 'About ' : ''}${size}</span></span></figcaption></figure>`;
}
const seals = (view, mode) => `<div class="seals">${seal(0, view?.lattice, mode)}${seal(1, view?.hash, mode)}</div>`;
// Bridge payouts on the way in (state.js: bridgeCredits), mainnet only. The reserve pays by the chain's own rule, with
// no payment, so those get rows of their own. A payout made as an ordinary payment is in the list already: it is only
// named as the bridge's there, never shown twice. A row opens the lock on Robinhood Chain; the bridge is a link away.
const BRIDGE_APP = 'https://bridge.nostra.sh/';
const rhTx = tx => `https://robinhoodchain.blockscout.com/tx/${tx}`;
export const creditsOf = a => (here().id === 'mainnet' && Array.isArray(a?.credits) ? a.credits : []);
const reserveOf = a => creditsOf(a).filter(c => c.paidBy === 'reserve');
const paidOf = a => new Map(creditsOf(a).filter(c => c.paidBy === 'payer').map(c => [c.paymentId, c]));
const creditGo = c => (c.robinhoodTx ? rhTx(c.robinhoodTx) : BRIDGE_APP);
// "Lock 4" links to the lock's transaction on Robinhood Chain (plain text when the record has none).
const lockLink = c => (c.robinhoodTx ? `<a href="${esc(rhTx(c.robinhoodTx))}" target="_blank" rel="noopener" title="Lock ${c.lock} on Robinhood Chain">Lock ${nf(c.lock)}</a>` : `Lock ${nf(c.lock)}`);
const bridgeLink = `<a href="${BRIDGE_APP}" target="_blank" rel="noopener" title="Open the bridge">Bridge</a>`;
const NO_LOCK = '<span class="tag need" title="The coins arrived, but the bridge’s record of this payout doesn’t match a lock in the vault">Lock not matched</span>';
const noPayments = () => emptyState({ title: 'No payments yet', text: `${faucetHere() ? 'Get testnet N from the faucet, or share your address.' : 'Share your address to receive coins.'} Blocks mined to this address show here too.`, action: '<a class="btn sm" href="#/receive">Show my address</a>' });

// A short list for the overview: payments and blocks this address mined, newest first.
// Each row carries its own name for screen readers: what it was, who with and how much.
// How many blocks hold a payment: its own block counted, 0 while it waits for one.
const confOf = p => (p?.height ? Math.max(1, Number(state.status?.height ?? p.height) - p.height + 1) : 0);
export function feedList(list, n = 6, mined = [], credits = []) {
  const reserve = credits.filter(c => c.paidBy === 'reserve'), paid = new Map(credits.filter(c => c.paidBy === 'payer').map(c => [c.paymentId, c]));
  if (!list.length && !mined.length && !reserve.length) return noPayments();
  const rows = [...list.map(p => ({ p, t: p.time ?? Infinity })), ...mined.map(b => ({ b, t: b.time ?? 0 })), ...reserve.map(c => ({ c, t: c.paidAtTime }))].sort((x, y) => y.t - x.t).slice(0, n);
  return `<ul class="list">${rows.map(({ p, b, c }) => {
    if (c) return `<li><a href="${esc(creditGo(c))}" target="_blank" rel="noopener" aria-label="${esc(`Received from the bridge, lock ${c.lock}, block ${nf(c.paidAtBlock)}, plus ${coins(c.nUnits, 4)} N. Opens ${c.robinhoodTx ? 'the lock on Robinhood Chain' : 'the bridge'} in a new tab`)}">${dirIcon(false)}<span class="t"><b>From the bridge</b><span class="wt"><span class="w">Lock ${nf(c.lock)}</span><span class="tm"> · ${when(c.paidAtTime)}</span></span></span><span class="a amt-in">+${coins(c.nUnits, 4)}${NM}</span></a></li>`;
    if (b) return `<li><a href="#/tx/${esc(b.id)}" aria-label="Block reward #${nf(b.height)}, mined, plus ${coins(b.reward, 4)} N. Open it"><span class="dir mined">${icon('pick')}</span><span class="t"><b>Block reward #${nf(b.height)}</b><span>Mined · ${when(b.time)}</span></span><span class="a amt-in">+${coins(b.reward, 4)}${NM}</span></a></li>`;
    const out = p.from === me(), self = out && p.to === me(), other = out ? p.to : p.from;
    const br = out ? null : paid.get(p.id);
    const trap = !out && !br && poses(p), who = self ? 'This account' : br ? `Lock ${nf(br.lock)}` : trap ? POSES : whoIs(other), label = state.labels[p.id];
    const kind = p.kind === 'keyChange' ? 'Keys changed' : self ? 'To yourself' : out ? 'Sent' : br ? 'From the bridge' : 'Received', what = label || kind;
    const sayRow = `${what}${self ? '' : br ? `, lock ${br.lock}` : `, ${out ? 'to' : 'from'} ${who || cut(other, 8, 6)}`}, ${self ? '' : out ? 'minus ' : 'plus '}${coins(p.amount, 4)} N${p.height ? (confOf(p) < finalHere() ? `, ${confOf(p)} of ${finalHere()} confirmations` : '') : ', waiting'}. Open it`;
    return `<li><a href="#/tx/${esc(p.id)}" aria-label="${esc(sayRow)}">${dirIcon(out)}<span class="t"><b>${esc(what)}</b><span class="wt"><span class="w${who ? '' : ' mono'}${trap ? ' bad' : ''}">${label ? `${kind} · ` : ''}${esc(who || cut(other, 8, 6))}</span><span class="tm"> · ${p.time ? when(p.time) : 'waiting'}</span></span></span><span class="a ${out ? '' : 'amt-in'}">${self ? '' : out ? '−' : '+'}${coins(p.amount, 4)}${NM}${p.height ? (confOf(p) < finalHere() ? `<small>${confOf(p)} of ${finalHere()}</small>` : '') : '<small>Waiting</small>'}</span></a></li>`;
  }).join('')}</ul>`;
}

// Both signatures of every payment in the list are checked on this device, once, and marked in the list.
const checked = new Map(); // payment id → 'checked' | 'checking' | 'none' | 'retry'
// What a check found, per payment id: the details read from its own signed bytes (`view`), and `own` when the keys are
// this wallet's own (asked of the key worker). The mark is worked out again from it each time a row is drawn, against the
// row the node lists now: a node that changes an amount, a party or a fee after the check gets "Doesn't check out"
// (a private report, 20 Dec).
const views = new Map();
const tries = new Map(); // payment id → failed tries; after a few, it is left for the payment page
let checking = null; // the node whose list is being checked now
// After a switch the old list is left as it is: its open checks are forgotten, and start again when its network is back.
addEventListener('networkchange', () => { for (const [id, v] of checked) if (v === 'checking') checked.delete(id); });
// What a check proves: both signatures were made by the sender's keys, for exactly the payment listed. The keys must be
// tied to the sender's address: carried in the payment, or the address's own first keys. After a key change the keys come
// from the node, and nothing here ties them to the address yet: the signatures may check out with them, but that proves
// nothing about the sender (`unproven`), so it is never called "both" (private reports, 20 Dec). Only for this
// wallet's own payments can such keys be proved: the key worker knows its own keys of every generation (`own`).
// The signed sender, recipient, amount and fee must be the ones the node listed. Anything else is a failure.
export function verdict(v, p, own = false) {
  const sigs = Boolean(v.lattice?.valid && v.hash?.valid);
  const keysOk = v.keysFrom === 'payment' || v.keysFrom === 'address' || (v.keysFrom === 'node' && own);
  const differs = [['from', 'Sender'], ['to', 'Recipient'], ['amount', 'Amount'], ['fee', 'Fee']].filter(([k]) => String(v[k]) !== String(p[k])).map(([, t]) => t);
  const same = v.id === p.id && !differs.length;
  const unproven = sigs && same && !keysOk && v.keysFrom === 'node' && Number(p.generation) > 0;
  return { ok: sigs && keysOk && same, unproven, sigs, keysOk, same, differs };
}
const markOf = p => { const e = views.get(p.id); if (!e) return checked.get(p.id); const r = verdict(e.view, p, e.own); return r.ok ? 'ok' : r.unproven ? 'node' : 'bad'; };
const sigMark = p => {
  if (p.kind === 'keyChange') return '<span class="sub" title="A key change: every node checks its signatures. Open it for details.">—</span>';
  const v = markOf(p);
  if (v === 'ok') return `<span class="tag ok" title="Both signatures check out: ${p.from === me() ? 'this account’s' : 'the sender’s'} keys signed exactly this payment">✓✓ Both</span>`;
  if (v === 'node') return '<span class="tag wait" title="The sender changed keys. The signatures check out with keys the node named, which this device can’t tie to the sender’s address yet.">Node’s keys</span>';
  if (v === 'bad') return '<span class="tag need" title="Open the payment to see what doesn’t match">Doesn’t check out</span>';
  if (v === 'none') return '<span class="sub">—</span>';
  if (v === 'retry') return '<span class="sub" title="Couldn’t check this yet. Open the payment to check it.">—</span>';
  return '<span class="sub"><span class="spin"></span></span>';
};
// This account's own payment after a key change: the keys the node gave are proved if the key worker knows them as its own
// (only while the wallet is unlocked; locked, the row says "Node's keys" until it is checked again).
async function ownView(v, p) {
  if (v.keysFrom !== 'node' || !v.lattice?.valid || !v.hash?.valid || p.from !== me() || v.from !== me() || isWatch() || !isUnlocked()) return false;
  return ask('ownKeys', { lattice: v.lattice.key, hash: v.hash.key, upTo: Number(state.account?.generation ?? p.generation ?? 0) }).then(Boolean, () => false);
}
async function checkIncoming(list) {
  if (checking === node || !node.features.signedPayments) { if (!node.features.signedPayments) list.forEach(p => checked.set(p.id, 'none')); return; }
  const at = checking = node;
  let failed = 0;
  try {
    for (const p of list) {
      if (p.kind === 'keyChange' || (checked.has(p.id) && checked.get(p.id) !== 'retry')) continue;
      if ((tries.get(p.id) ?? 0) >= 3) continue;
      checked.set(p.id, 'checking');
      try {
        const s = await at.signed(p.id), v = await ask('verify', { hex: s.payment, network: net(), keys: s.keys });
        if (at !== node) return;
        views.set(p.id, { view: v, own: await ownView(v, p) }); failed = 0;
        // Locked, nothing can say yet whether the keys are this wallet's own: asked again once it is unlocked.
        if (v.keysFrom === 'node' && p.from === me() && !isWatch() && !isUnlocked()) checked.delete(p.id); else checked.set(p.id, 'checked');
      } catch {
        if (at !== node) return;
        // the node or the worker had a problem with this one: mark it and go on with the rest; tried again later
        tries.set(p.id, (tries.get(p.id) ?? 0) + 1); checked.set(p.id, 'retry'); failed++;
      }
      const cell = document.querySelector(`[data-sig="${CSS.escape(p.id)}"]`); if (cell) cell.innerHTML = sigMark(p);
      if (failed >= 3) break; // three in a row: the node seems to be away, so stop asking until the next refresh
    }
  } finally { if (checking === at) checking = null; }
}

// The full table for History: payments and the blocks this address mined, newest first, in one ledger.
// Columns: what it was (and with whom), status, signatures, time, fee, amount. Amounts sit right, in tabular figures.
// In a narrow panel the rows become cards (CSS container query), and Signatures and Fee step aside: the payment page has both.
const MATURE = 19; // blocks on top of the one that made a mining reward before it can be spent (chain.js REWARD_WAIT counts that block too)
function minedRow(b) {
  const tip = Number(state.status?.height ?? 0), left = tip ? MATURE - (tip - b.height) : 0;
  const status = left > 0 ? `<span class="hx-st wait">Spendable in ${left} block${left === 1 ? '' : 's'}</span>` : '<span class="hx-st ok">Spendable</span>';
  const label = state.labels[b.id];
  return `<tr data-go="#/tx/${esc(b.id)}" tabindex="0"><td class="c-who"><span class="hx-who"><span class="dir mined">${icon('pick')}</span><span class="hx-t"><b>${label ? esc(label) : `Block reward #${nf(b.height)}`}</b><span>${label ? `Block reward #${nf(b.height)}` : 'Mined to this address'}</span></span></span></td>
    <td class="c-st">${status}</td><td class="c-sig"><span class="sub" title="Mining rewards are made by the block itself, so they carry no signatures">—</span></td>
    <td class="c-time">${b.time ? when(b.time) : '—'}</td><td class="c-fee r">—</td><td class="c-amt r amt-in"><b>+${coins(b.reward, 4)}${NM}</b></td></tr>`;
}
// A payout of the bridge's reserve: no payment and no signatures, so the row opens the lock on Robinhood Chain.
function creditRow(c) {
  const conf = confOf({ height: c.paidAtBlock }), F = finalHere();
  return `<tr data-ext="${esc(creditGo(c))}" tabindex="0"><td class="c-who"><span class="hx-who">${dirIcon(false)}<span class="hx-t"><b title="Received from the bridge">From the bridge</b><span>${lockLink(c)} · block ${nf(c.paidAtBlock)} · ${bridgeLink}</span></span></span></td>
    <td class="c-st">${conf < F ? `<span class="hx-st wait" title="In block ${nf(c.paidAtBlock)}. Final at ${F} confirmations.">${conf} of ${F} confirmations</span>` : `<span class="hx-st ok">In block ${nf(c.paidAtBlock)}</span>`}${c.lockMatches ? '' : ` ${NO_LOCK}`}</td>
    <td class="c-sig"><span class="sub" title="The bridge issues these coins by the chain’s own rule, so there is no payment to sign">—</span></td>
    <td class="c-time">${when(c.paidAtTime)}</td><td class="c-fee r">—</td><td class="c-amt r amt-in"><b>+${coins(c.nUnits, 4)}${NM}</b></td></tr>`;
}
function payRow(p, br = null) {
  const out = p.from === me(), self = out && p.to === me(), other = out ? p.to : p.from, trap = !out && !br && poses(p), who = self ? 'This account' : trap ? POSES : whoIs(other), label = state.labels[p.id];
  const kind = p.kind === 'keyChange' ? 'Keys changed' : self ? 'To yourself' : out ? 'Sent' : br ? 'From the bridge' : 'Received';
  const whom = br ? `${lockLink(br)} · ${bridgeLink}` : trap ? `<span class="bad">${POSES}</span>` : who ? esc(who) : `<span class="mono">${esc(cut(other, 10, 6))}</span>`;
  return `<tr data-go="#/tx/${esc(p.id)}" tabindex="0"><td class="c-who"><span class="hx-who">${dirIcon(out)}<span class="hx-t"><b>${label ? esc(label) : kind}</b><span>${label ? `${kind} · ` : ''}${whom}</span></span></span></td>
    <td class="c-st">${p.height ? (confOf(p) < finalHere() ? `<span class="hx-st wait" title="In block ${nf(p.height)}. Final at ${finalHere()} confirmations.">${confOf(p)} of ${finalHere()} confirmations</span>` : `<span class="hx-st ok">In block ${nf(p.height)}</span>`) : '<span class="hx-st wait">Waiting for a block</span>'}</td><td class="c-sig" data-sig="${esc(p.id)}">${sigMark(p)}</td>
    <td class="c-time">${p.time ? when(p.time) : 'Not yet'}</td><td class="c-fee r">${out ? `${coins(p.fee, 4)}${NM}` : '—'}</td>
    <td class="c-amt r ${out ? '' : 'amt-in'}"><b>${p.kind === 'keyChange' ? '—' : `${self ? '' : out ? '−' : '+'}${coins(p.amount, 4)}${NM}`}</b></td></tr>`;
}
// When a filter on its own finds nothing, say why in its own words; a search that finds nothing offers the way back.
const NONE = { in: ['No payments received yet', 'Payments sent to this address show here.'], out: ['Nothing sent yet', 'Payments this wallet sends show here.'], mined: ['No blocks mined yet', 'Blocks mined to this address show here, with when each reward can be spent.'], waiting: ['Nothing is waiting', 'Every payment is already in a block.'], labelled: ['No notes yet', 'Open a payment and give it a private note, like “Rent” or “Invoice 12”.'] };
function table(rows, total, { kind = 'all', text = '' } = {}) {
  if (!total) return noPayments();
  if (!rows.length) {
    const back = '<button class="btn sm" type="button" id="clearq">Show everything</button>';
    if (!text.trim() && NONE[kind]) return emptyState({ title: NONE[kind][0], text: NONE[kind][1], action: back });
    return emptyState({ title: 'Nothing matches', text: `Nothing ${kind === 'all' ? 'in your history' : 'under this filter'} matches “${esc(text.trim())}”.`, action: back });
  }
  return `<table class="hx-table"><thead><tr><th class="c-who">Payment</th><th class="c-st">Status</th><th class="c-sig">Signatures</th><th class="c-time">Time</th><th class="c-fee r">Fee</th><th class="c-amt r">Amount</th></tr></thead><tbody>${rows.map(r => (r.b ? minedRow(r.b) : r.c ? creditRow(r.c) : payRow(r.p, r.br))).join('')}</tbody></table>`;
}
const openRow = (tr, e) => {
  if (tr.dataset.go) location.hash = tr.dataset.go;
  else if (tr.dataset.ext) open(tr.dataset.ext, '_blank', 'noopener');
  e.preventDefault();
};
document.addEventListener('click', e => { const tr = e.target.closest('tr[data-go],tr[data-ext]'); if (tr && !e.target.closest('a,button')) openRow(tr, e); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const tr = e.target.closest?.('tr[data-go],tr[data-ext]'); if (tr && e.target === tr) openRow(tr, e); });

// The address in full, in groups of four, so it can be read and compared group by group.
const fullAddress = a => `<div class="addr4 notranslate" translate="no" aria-label="${esc(a)}">${groups(a).split(' ').map((g, i) => `<span${i === 0 ? ' class="px"' : ''}>${esc(g)}</span>`).join('')}</div>`;

// What the address book says about the recipient, as a line under the To field and a note in the confirm screen.
function recipientNote(to, { full = false } = {}) {
  const own = ownAccount(to);
  if (own) return `<div class="note ok-note"><div><b>${icon('key')} Your account ${esc(own.name)}</b>Another account of this wallet.</div></div>`;
  const c = checkTo(to);
  if (c.kind === 'saved') return `<div class="note ok-note"><div><b>${icon('book')} ${esc(c.contact.name)}</b>Saved in your address book.</div></div>`;
  if (c.kind === 'lookalike' && c.paid) return `<div class="note bad-note"><div><b>Careful: you haven’t paid this address before</b>It only looks like <span class="mono">${esc(cut(c.paid, 10, 8))}</span>, which you paid: ${c.differs} character${c.differs > 1 ? 's differ' : ' differs'}. Someone may have made a look-alike address to catch payments.${full ? ' Get the address from the person you’re paying, not from your history.' : ''}</div></div>`;
  if (c.kind === 'lookalike') return `<div class="note bad-note"><div><b>Careful: this is not “${esc(c.contact.name)}”</b>It looks like the saved address but ${c.differs} character${c.differs > 1 ? 's differ' : ' differs'}. Someone may have made a look-alike address to catch payments.${full ? ' Compare every group below with the saved address before going on.' : ''}</div></div>`;
  return `<div class="note warn"><div><b>New address</b>It isn’t in your address book. A wrong character in an address isn’t caught for you, so compare it group by group.</div></div>`;
}

const wrongNet = link => Boolean(link.network && link.network !== here().id);
// A link that names one network, and one this wallet doesn't know. (None, or two: the link was cut or put together wrong.)
const strange = to => { const on = [...to.matchAll(/[?&]network=([^&]*)/gi)].map(x => x[1]); return on.length === 1 && Boolean(on[0]) && !/^(mainnet|testnet)$/i.test(on[0]); };
const networkOf = link => (link.network === 'testnet' ? 'testnet' : 'mainnet');

// SEND: the form, then one confirm screen (full address, fee, total, warnings), then both signatures, then send.
export function send(tab = 'pay') {
  if (tab === 'book') return addressBook();
  if (isWatch()) return watchOnly('Send', 'This wallet just watches an address. It has no keys here, so it can’t sign payments.');
  // Fees go by size: the node's price per 1,000 bytes times the size of this account's next payment.
  const perKB = () => nodePerKB(state.status?.feePerKB, here().feePerKB); // the node's price, kept between the network's lowest and 10 times it
  const size = () => paymentSize(state.account);
  const fees = () => feeOptions({ size: size(), perKB: perKB() }, Number(state.status?.waiting ?? 0));
  const minFee = () => fees().normal;
  const feeHint = () => `Fees go by size: ${coins(perKB())} a KB, about ${coins(minFee(), 4)} for this payment. When blocks are full, Fast is picked up sooner.`;
  let speedPick = 'normal', note = '', maxed = false; // state.draft: what was typed, kept while the wallet is open
  const fee = () => fees()[speedPick];
  const left = (fe = minFee()) => { const v = spendable(state.account ?? { spendable: 0 }) - fe; return v > 0n ? v : 0n; };

  const summary = () => {
    const f = $('#f'); if (!f) return;
    if (state.account && BigInt(state.account.balance ?? 0) > 0n) $('#nocoins')?.remove(); // coins arrived while the screen was open
    const v = toUnits(typedAmount(f.amt)) ?? 0n, fe = fee();
    $('#feehint').textContent = feeHint();
    const N = u => amount(u);
    const over = v + fe > left(0n) && v;
    if (!state.account) { // the node hasn't answered yet, so the balance and the payment's size aren't known
      $('#sum').innerHTML = `<dl class="kv slip"><div><dt>Spendable</dt><dd class="num sub">—</dd></div><div><dt>Amount</dt><dd class="num">${N(v)}</dd></div><div><dt>Fee</dt><dd class="num sub">—</dd></div></dl><p class="hint">The fee and what’s left show once the node answers.</p>`;
      for (const b of $$('#speed button')) b.querySelector('small').textContent = '';
      return;
    }
    $('#sum').innerHTML = `<dl class="kv slip"><div><dt>Spendable</dt><dd class="num">${N(left(0n))}</dd></div><div><dt>Amount</dt><dd class="num">${N(v)}</dd></div><div><dt>Fee, ${speedPick}<small>${kb(size())} at ${amount(perKB())} a KB${speedPick === 'fast' ? `, ×${fastTimes(state.status?.waiting ?? 0)} for a faster slot` : ''}</small></dt><dd class="num">${N(fe)}</dd></div><div class="tot"><dt>Total</dt><dd class="num">${N(v + fe)}</dd></div><div class="after"><dt>Left after</dt>${over ? '<dd class="num bad">More than you have</dd>' : `<dd class="num">${N(left(0n) - v - fe > 0n ? left(0n) - v - fe : 0n)}</dd>`}</div></dl>`;
    for (const b of $$('#speed button')) { const k = b.dataset.s; b.querySelector('small').textContent = coins(fees()[k]); }
  };
  const problem = text => { const s = $('#f .say'); s.textContent = text; s.className = text ? 'say bad' : 'say'; };
  // A send that can't start at all gets the kit's red state card under the form, not a field message.
  const blocked = (title, text, action = '') => { problem(''); const d = $('#done'); if (d) d.innerHTML = `<div class="k-state rise" data-kind="bad" role="alert"><span class="k-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4l9 16H3zM12 10v4M12 17v.5"/></svg></span><div><b>${esc(title)}</b><p>${text}</p>${action ? `<div class="k-act">${action}</div>` : ''}</div></div>`; };
  const look = () => { const f = $('#f'), link = readLink(f.to.value.trim()), to = lower(link ? link.address : f.to.value.trim()); $('#who2').innerHTML = isAddress(to) && to !== me() ? recipientNote(to) : ''; };

  const dialog = (to, v, fe) => {
    let signed = null, signedWith; // the signed payment, and the key generation it was signed with
    // The payment belongs to the network shown here. Its name goes to the key worker with the payment, and the same node is
    // asked from the first question to the last; if the wallet is on another network by then, nothing is signed.
    const shown = here(), at = node;
    const hold = on => { d.busy = on; state.paying = on; };
    // The counter (this account's payment number) and last block this payment gets: the node's word, checked when it is
    // signed (core/trust.js). A last block from a height the clock can't explain isn't shown.
    let shownNext = state.account?.nextNonce ?? null, anchor = null;
    const lastBlock = () => { const h = Number(state.status?.height ?? 0); return heightProblem(shown, h) ? 0 : h + Math.ceil(86_400 / (shown.blockSeconds || 60)); };
    const counterRow = () => `<div id="ctr"><dt>Payment number</dt><dd>${shownNext == null ? '<span class="sub">…</span>' : `<span class="num">${esc(String(shownNext))}</span> <span class="sub">this account’s next one</span>`}${lastBlock() && !farBehind(shown, state.status?.height) ? `<br><span class="sub">Valid until about block ${nf(lastBlock())}, a day from now</span>` : ''}</dd></div>`;
    const where = `<div class="paynet${onTest() ? '' : ' real'}"><b>${esc(shown.label)}</b><span>${onTest() ? 'Test coins, with no value.' : 'Real coins. A payment can’t be undone.'}</span></div>`;
    const c = checkTo(to), lookalike = c.kind === 'lookalike';
    const details = `${where}<p class="flabel mt">To${c.kind === 'saved' ? ` · ${esc(c.contact.name)}` : ''}</p>${fullAddress(to)}
      <dl class="kv mt">${many() ? `<div><dt>From</dt><dd>${esc(accountName())} <span class="sub mono">${esc(cut(me(), 6, 4))}</span></dd></div>` : ''}<div><dt>They get</dt><dd>${amount(v)}</dd></div><div><dt>Fee</dt><dd>${amount(fe)} <span class="sub">${speedPick === 'fast' ? 'fast' : 'normal'}</span></dd></div><div class="tot"><dt>Total</dt><dd><b>${amount(v + fe)}</b></dd></div>${counterRow()}${note ? `<div><dt>Note</dt><dd>${esc(cleanLabel(note))} <span class="sub">(kept on this device as the payment’s label)</span></dd></div>` : ''}</dl>`;
    const d = modal({
      title: 'Check and confirm',
      body: `${details}<div class="mt">${recipientNote(to, { full: true })}</div><div id="fresh"></div><div id="earlier"><p class="hint mt" id="asking"><span class="spin"></span> Checking your earlier payments…</p></div>
        <label class="check mt"><input type="checkbox" id="checked"> I compared the address, group by group${lookalike ? ', and I’m sure it’s the right one' : ''}.</label>
        <p class="hint" style="margin-top:12px">Your keys sign twice: ML-DSA-65 (lattice maths) and SLH-DSA-SHA2-128s (hash maths), about ${kb(SIG_BYTES)} together. Payments can’t be undone.</p>`,
      foot: `<p class="say" role="status"></p><button class="btn" type="button" data-no>Cancel</button><button class="btn main" type="button" data-sign disabled>${icon('key')} Sign with both keys</button>`,
    });
    // An address the chain has never seen (no payments, no keys, no coins, no blocks) is often a typo. Say so calmly,
    // and ask for one more tick before signing. If the node can't be asked, nothing is held up.
    let freshOk = true, earlierOk = false;
    const gate = () => { const b = d.foot.querySelector('[data-sign]'), c = d.el.querySelector('#checked'); if (b && c) b.disabled = !(c.checked && freshOk && earlierOk); };
    const fresh = (ownAccount(to) ? Promise.resolve(null) : at.account(to)).then(a => {
      if (!a) return;
      const unused = !Number(a?.count ?? 0) && !a?.keysStored && !Number(a?.generation ?? 0) && BigInt(a?.balance ?? 0) === 0n && !Number(a?.mined?.count ?? 0) && !(a?.payments?.length);
      const box = d.el.querySelector('#fresh');
      if (!unused || !box) return;
      freshOk = false;
      box.innerHTML = `<div class="note warn mt"><div><b>A new address on the chain</b>This address has never been used on the chain. Check it before sending.</div></div>
        <label class="check mt"><input type="checkbox" id="freshok"> I checked it. It’s right.</label>`;
      box.querySelector('#freshok').onchange = e => { freshOk = e.target.checked; gate(); };
      gate();
    }).catch(() => {});
    // Earlier payments of this account (core/trust.js checkEarlier). Those the node has are shown, on their way. One it doesn't
    // have may still go in: with this payment's counter only one of the two can, with another both could, so the person
    // decides, knowing that. The same amount to the same address, settled by the node's word alone, asks as well. "Send that
    // payment again" sends the same bytes; it never unlocks a new payment. If this can't be checked, nothing is signed.
    const earlier = (async () => {
      const acct = await at.account(me()), own = isOwn(at);
      const r = await checkEarlier({ kept: await keptSent(), network: shown.name, address: me(), account: acct, node: at, own, height: Number(state.status?.height ?? 0), sure: sureHeight(shown), ...checker(acct) });
      if (r.done.length || r.marks.length || r.unmark.length) settleSent(r).catch(() => {});
      shownNext = acct.nextNonce; anchor = r.anchor;
      const row = d.el.querySelector('#ctr'), box = d.el.querySelector('#earlier'); if (row) row.outerHTML = counterRow();
      if (!box) return;
      box.querySelector('#asking')?.remove();
      const to6 = x => `<span class="mono">${esc(cut(x, 6, 4))}</span>`, one = p => `${amount(BigInt(p.amount))} to ${to6(p.to)}, payment number ${esc(p.nonce)}`;
      const before = paidBefore(r.said, to, v), elsewhere = list => list.filter(p => own || p.to !== to);
      const word = p => (p.word === 'waiting' ? 'waiting for a block' : p.word === 'used' ? 'replaced by another payment of yours' : p.block ? `in block ${nf(p.block)}` : 'in a block');
      const again = p => (p.hex ? `<div class="row gap"><button class="btn sm" type="button" data-resend="${esc(p.id)}">Send that payment again</button></div>` : '');
      const few = list => list.slice(-3).map(one).join('; ') + (list.length > 3 ? `; and ${list.length - 3} more` : '');
      const landed = elsewhere(r.landed), waiting = elsewhere(r.waiting);
      if (landed.length) box.insertAdjacentHTML('beforeend', `<p class="hint mt">${own ? 'Already paid, in a block' : 'In a block, the node says'}: ${few(landed)}.</p>`);
      if (waiting.length) box.insertAdjacentHTML('beforeend', `<p class="hint mt">Still on its way: ${few(waiting)}. This new payment comes after it.</p>`);
      if (before.other.length) box.insertAdjacentHTML('beforeend', `<p class="hint mt">You sent this address another amount before: ${before.other.slice(-3).map(p => `${one(p)} (${word(p)}, the node says)`).join('; ')}.</p>`);
      if (r.replaced.length) box.insertAdjacentHTML('beforeend', `<p class="hint mt">This takes the place of your earlier payment of ${one(r.replaced[0])}, which the node doesn’t have: the same number, so only one of the two can go in.</p>`);
      if (r.risky.length) {
        const why = p => (p.why === 'odd' ? 'What the node says about it doesn’t add up' : p.why === 'unasked' ? 'The node gave no answer about it' : 'It isn’t in a block, and the node doesn’t have it');
        box.insertAdjacentHTML('beforeend', `<div class="note warn mt" role="alert"><div><b>An earlier payment may still go in</b>${r.risky.map(p => `<p>${one(p)}, signed ${when(p.at)}. ${why(p)}, so it may still go in. If you make a new payment, both may be paid.</p>${again(p)}`).join('')}<p class="say" role="status"></p></div></div>
          <label class="check mt"><input type="checkbox" data-anyway> Send a new payment anyway. I know both may be paid.</label>`);
      }
      if (before.same.length) {
        box.insertAdjacentHTML('beforeend', `<div class="note warn mt" role="alert"><div><b>You already sent this address the same amount</b>${before.same.slice(-3).map(p => `<p>${one(p)}, signed ${when(p.at)}. ${p.word === 'used' ? 'The node says another payment of yours took its number, so this one can’t go in any more. This wallet can’t check that: if it isn’t so, both may be paid. Look in History first.</p>' : `The node says it’s ${word(p)}, but this wallet can’t check that. If they say nothing came, don’t pay twice: ${p.hex ? 'send that same payment again. It can only go in once.' : 'write to help@nostra.sh first.'}</p>${again(p)}`}`).join('')}<p class="say" role="status"></p></div></div>
          <label class="check mt"><input type="checkbox" data-anyway> Pay a second time. I know both may be paid.</label>`);
      }
      const sure = farBehind(shown, state.status?.height);
      if (sure) box.insertAdjacentHTML('beforeend', `<div class="note warn mt" role="alert"><div><b>The node seems to be behind</b>It says the newest block is ${nf(state.status.height)}, but by now the chain should be past about block ${nf(sure)}. A payment signed now may be out of date already and never arrive. Wait until the node has caught up, or check this device’s clock.</div></div>
          <label class="check mt"><input type="checkbox" data-anyway> Send anyway. I know it may never arrive.</label>`);
      // Every question above needs its own answer before anything can be signed.
      const ticks = [...box.querySelectorAll('[data-anyway]')], answered = () => { earlierOk = ticks.every(t => t.checked); gate(); };
      for (const t of ticks) t.onchange = answered;
      // The same signed bytes again: they can only go in once. Counted as sent only when the node names this very payment.
      // Afterwards the dialog closes: a new payment is a new decision, made after a look at History.
      for (const b of box.querySelectorAll('[data-resend]')) b.onclick = async () => {
        const p = [...r.risky, ...before.same].find(x => x.id === b.dataset.resend), told = b.closest('.note').querySelector('.say');
        b.disabled = true;
        try {
          const answer = await at.submit(p.hex).catch(async e => { if ((await at.payment(p.id).catch(() => null))?.id === p.id) return { id: p.id }; throw e; });
          if (answer?.id !== p.id) throw new Error('The node’s answer wasn’t about this payment. Look in History before you send anything new.');
          d.close(); toast('Sent again. It can only go in once. Look in History before you make a new payment.', 'good');
        } catch (e) {
          const should = /counter should be (\d+)/i.exec(e?.message ?? '')?.[1];
          told.textContent = !should ? e.message : BigInt(should) > BigInt(p.nonce) ? 'The node says its number is used already, so it can’t go in any more. Look in History before you make a new payment.' : 'The node can’t take it yet: it waits for an earlier payment number. Look in History before you make a new payment.';
          told.className = 'say bad'; b.disabled = false;
        }
      };
      answered();
    })().catch(e => {
      const box = d.el.querySelector('#earlier');
      if (box) box.innerHTML = `<p class="say bad mt">This wallet couldn’t check its earlier payments, so nothing can be signed now. ${typeof e?.status === 'number' ? esc(e.message) : 'Close this and try again in a moment.'}</p>`;
    });
    d.el.querySelector('#checked').onchange = gate;
    const say = (t, bad) => { const s = d.foot.querySelector('.say'); if (s) { s.textContent = t; s.className = bad ? 'say bad' : 'say'; } };
    d.foot.querySelector('[data-no]').onclick = () => d.close();

    const steps = (view, failed) => seals(view, failed ? 'fail' : 'busy');
    const toName = ownAccount(to) ? `Your account ${ownAccount(to).name}` : c.kind === 'saved' ? c.contact.name : '';
    const short = `${where}<dl class="kv mt"><div><dt>To</dt><dd class="mono">${esc(toName ? `${toName}, ${cut(to, 10, 8)}` : cut(to, 10, 8))}</dd></div><div class="tot"><dt>Total</dt><dd><b>${amount(v + fe)}</b></dd></div></dl>`;

    const ready = async () => {
      // These checks answer only on this network: a switch meanwhile ends the wait (the screen it was for is gone).
      const switched = new Promise(done => addEventListener('networkchange', done, { once: true }));
      const moved = () => at !== node && (say('The network changed. Nothing was signed. Close this and review the payment again.', true), true);
      await Promise.race([fresh, switched]); if (moved()) return false;
      if (!freshOk) { gate(); return false; } // the never-used note just appeared: it needs its tick first
      await Promise.race([earlier, switched]); if (moved()) return false;
      if (!earlierOk) { gate(); return false; } // an earlier payment may still go in: it needs its answer first
      return true;
    };
    let started = false;
    d.foot.querySelector('[data-sign]').onclick = async function sign() {
      if (started) return; started = true;
      try { if (!await ready()) return; } finally { started = false; }
      hold(true); d.title('Signing with both keys');
      d.set(`${short}<div class="mt">${steps(null)}</div>`, '<p class="say" role="status">Keep this open. The hash signature takes a moment.</p><button class="btn main" type="button" disabled><span class="spin"></span> Signing…</button>');
      try {
        // The network this wallet is set to, with this wallet's name and first block for it. A node on another network stops
        // here, and so does a switch since the payment was confirmed: nothing is signed.
        const on = net();
        if (on.name !== shown.name || at !== node) throw Object.assign(new Error('The network changed. Nothing was signed. Close this and review the payment again.'), { final: true });
        // The account as the chain has it now picks the form: once the chain keeps this account's keys, the payment
        // names the address and leaves the keys out (the short form), which is what the fee was priced for.
        const acct = await at.account(me()), fields = signingFields(acct, me());
        if (fe < feeFor(paymentSize(acct), perKB())) throw Object.assign(new Error('The fee for this payment changed. Nothing was signed. Close this and review it again.'), { final: true });
        if (String(acct.nextNonce) !== String(shownNext)) throw Object.assign(new Error('This account’s payment number changed. Nothing was signed. Close this and review the payment again.'), { final: true });
        await proveIt(at, acct, anchor); signedWith = Number(acct?.generation ?? 0);
        signed = await ask('sign', { payment: { to, amount: String(v), fee: String(fe), nonce: acct.nextNonce, ...fields }, network: on, height: Number(state.status?.height ?? 0), generation: Number(acct?.generation ?? 0), signer: me(), confirmed: shown.name });
      } catch (e) {
        hold(false); d.title('Nothing was signed'); d.set(`${short}<div class="mt">${steps(null, true)}</div>`, `<p class="say bad">${esc(e.message)}</p><button class="btn" type="button" data-no>Close</button>${e.final ? '' : '<button class="btn main" type="button" data-again>Try again</button>'}`);
        d.foot.querySelector('[data-no]').onclick = () => d.close();
        const again = d.foot.querySelector('[data-again]'); if (again) again.onclick = sign; // nothing was signed, so asking again is safe
        return;
      }
      const s = signed.view, mine = s.from === me(), ok = s.lattice.valid && s.hash.valid && mine;
      hold(false); d.title(ok ? 'Signed twice. Ready to send.' : mine ? 'A signature didn’t check out' : 'Signed by another address');
      d.set(`${short}<dl class="kv"><div><dt>Signed by</dt><dd class="mono${mine ? '' : ' bad'}">${esc(cut(s.from, 10, 8))}</dd></div><div><dt>Payment number</dt><dd class="num">${esc(s.nonce)} <span class="sub">valid until block ${nf(s.expires)}</span></dd></div></dl>${mine ? '' : '<p class="say bad">These keys aren’t this account’s. Don’t send. Lock the wallet and open it again.</p>'}<div class="mt">${steps(s)}</div><p class="hint" style="margin-top:10px">Payment <span class="mono">0x${esc(cut(s.id, 10, 8))}</span>. Both signatures travel with it, and every node checks both.</p>`,
        `<p class="say" role="status"></p><button class="btn" type="button" data-no>Don’t send</button><button class="btn main" type="button" data-send ${ok ? '' : 'disabled'}>${icon('send')} Send payment</button>`);
      d.foot.querySelector('[data-no]').onclick = () => d.close();
      d.foot.querySelector('[data-send]').onclick = async () => {
        const b = d.foot.querySelector('[data-send]'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Sending…'; hold(true);
        try {
          // Kept before it leaves, so it is known even if no answer comes (core/trust.js). If it can't be kept, it isn't sent.
          await keepSent(sentEntry({ network: shown.name, from: me(), id: s.id, nonce: s.nonce, expires: s.expires, to, amount: String(v), fee: String(fe), hex: signed.hex, generation: signedWith }))
            .catch(() => { throw new Error('This wallet couldn’t keep a copy of the signed payment, so nothing was sent. Try again.'); });
          // Sent only when the node names this very payment: the id it gives back is the one worked out here.
          const id = s.id;
          try { if ((await at.submit(signed.hex))?.id !== id) throw Object.assign(new Error('The node’s answer wasn’t about this payment.'), { odd: true }); } catch (e) {
            // A timeout or a lost reply doesn't mean it wasn't sent: ask the node for this payment before saying so.
            const there = await at.payment(id).catch(err => (err?.status === 404 ? null : undefined));
            if (there?.id !== id) { e.held = /It is held/i.test(e.message); e.unsure = e.held || there !== null || e.odd || !e.status; throw e; }
          }
          if (note) { state.labels[id] = cleanLabel(note); saveLabels().catch(err => toast(`The note wasn’t saved: ${err.message}`, 'bad')); }
          hold(false); d.close();
          toast('Sent. It’s waiting for the next block.', 'good');
          $('#f')?.reset(); note = ''; summary(); look();
          const known = checkRecipient(state.book, to).kind === 'saved';
          if (known) { state.book = markPaid(state.book, to); saveBook().catch(() => {}); }
          if ($('#done')) {
            $('#done').innerHTML = `<div class="k-state rise" data-kind="ok" role="status"><span class="k-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><div><p class="k-big">${amount(v)}</p><b>On its way</b><p>To ${ownAccount(to) ? `<b>your account ${esc(ownAccount(to).name)}</b>, ` : ''}<span class="mono">${esc(cut(to, 10, 8))}</span>, signed twice. It lands with the next block, in about a minute. <span class="tag st w">Waiting</span></p><div class="k-act"><a class="btn main sm" href="#/tx/${esc(id)}">See the payment</a></div>${known || ownAccount(to) ? '' : `<div class="row gap" id="keep" style="margin-top:8px"><input name="keepname" aria-label="Name for this address" placeholder="Name for this address" maxlength="40" style="max-width:240px"><button class="btn sm" type="button" data-keep>Save to address book</button></div>`}</div></div>`;
            // The box sits inside the send form, so it is a plain button (and Enter in its field) rather than a form.
            const keep = $('#keep'), save = async () => { try { state.book = addContact(state.book, { name: keep.querySelector('input').value, address: to }); await saveBook(); keep.outerHTML = '<span class="sub">Saved.</span>'; } catch (err) { toast(err.message, 'bad'); } };
            keep?.querySelector('[data-keep]').addEventListener('click', save);
            keep?.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); save(); } });
          }
          loadAccount().then(summary).catch(() => {});
        } catch (e) {
          hold(false);
          // The account's number moved on (another tab or device paid first): these bytes can never go in, so there is nothing to try again.
          const should = /counter should be (\d+)/i.exec(e.message)?.[1];
          if (should && BigInt(should) < BigInt(s.nonce)) e.held = e.unsure = true; // ahead of the node's: it may hold it, also when it is asked twice
          if (!e.unsure && should && BigInt(should) > BigInt(s.nonce)) { b.remove(); const no = d.foot.querySelector('[data-no]'); if (no) no.textContent = 'Close'; return say('The node says another payment from this account went first, so this one can’t go in. Close this and review the payment again.', true); }
          b.disabled = false; b.innerHTML = 'Try again'; if (e.unsure) { const no = d.foot.querySelector('[data-no]'); if (no) no.textContent = 'Close'; }
          say(e.held ? 'The node waits for an earlier payment of yours first. This one may still go in after it. Look in History before you make a new one.' : e.unsure ? 'We couldn’t confirm that it was sent. It may have been sent. Press Try again: this payment can only go in once. Or look in History before you make a new one.' : e.message, true); }
      };
    };
  };

  return {
    html: `${page({ title: 'Send', art: 'mint', alt: 'An engraved coin press with the words DVO CONSENTIVNT, two agree', la: 'Mitte', sub: 'Every payment is signed by both of your keys.' })}
      ${tabs('send', [['pay', 'New payment'], ['book', 'Address book']], 'pay')}
      <div class="deck">
        <form class="k-panel sheet s7" id="f" novalidate><div class="sheet-h"><h3>${icon('send')} New payment</h3>${fromTag()}</div><div class="sheet-b">
          <label>To<input name="to" class="mono" list="contacts" placeholder="Address, nostra: link or saved name" autocomplete="off" spellcheck="false" autocapitalize="none" required></label>
          <datalist id="contacts">${state.book.map(c => `<option value="${esc(c.address)}">${esc(c.name)}</option>`).join('')}</datalist>
          <div id="who2"></div>
          <label style="margin-top:14px">Amount<div class="inwrap"><input name="amt" inputmode="decimal" placeholder="0.0" autocomplete="off" required><button type="button" class="in-btn" id="max">Max</button></div></label>
          <div style="margin-top:14px"><span class="flabel">Fee</span><div class="seg speeds" id="speed" style="margin-top:6px"><button type="button" data-s="normal" aria-pressed="true">Normal <small></small></button><button type="button" data-s="fast" aria-pressed="false">Fast <small></small></button></div></div>
          <p class="hint" id="feehint">${feeHint()}</p>
          <p class="hint" id="notehint" hidden></p>
          <p class="say" role="alert" aria-live="assertive"></p>
          <div class="row gap"><button class="btn main">${icon('check')} Review payment</button><button class="btn ghost" type="reset">Clear</button></div>
          <div id="done"></div>
        </div></form>
        <div class="s5 stackv">
          <div class="k-panel sheet sigplan"><div class="sheet-h"><h3>${icon('key')} Signed twice</h3></div>
            ${seals(null, 'idle')}
            <p class="hint">Both must check out, or nothing is sent.</p></div>
          <div class="k-panel sheet"><div class="sheet-h"><h3>Summary</h3></div><div class="sheet-b" id="sum"></div></div>
        </div>
      </div>`,
    async run(onEnd) {
      // the last answer is enough to open the form at once; live() brings the fresh one
      const f = $('#f');
      const from = me(), on = here().id; onEnd?.(() => { state.draft = isUnlocked() && (f.to.value.trim() || f.amt.value.trim()) ? { from, on, to: f.to.value, amt: typedAmount(f.amt), note } : null; }); // nothing is kept past a lock
      // Nothing to spend yet: say so up front, with the two ways to get coins, instead of letting the form fail later.
      const noCoins = () => { if ($('#f') && !$('#nocoins') && state.account && left(0n) === 0n && BigInt(state.account.balance ?? 0) === 0n) f.querySelector('.sheet-b').insertAdjacentHTML('afterbegin', `<div class="note" id="nocoins"><div><b>Nothing to send yet</b>This account has no coins. <a href="#/receive">Receive some</a>${faucetHere() ? ' or get free ones from the faucet on the <a href="#/overview">overview</a>' : ''}.</div></div>`); };
      noCoins();
      // A request made on the other network isn't filled in: paying it here would send other coins than were asked for.
      // It is kept, and fills itself in after a press on the switch.
      let payee = ''; // who the amount in the form is for
      const fill = link => {
        if (wrongNet(link)) {
          state.payWait = link; f.to.value = ''; look();
          const its = networkOf(link); blocked(`This request is for the ${its}`, `You are on the ${here().label.toLowerCase()}, so nothing was filled in. Switch to the ${its} ${DESKTOP ? 'in Settings' : 'at the top'} to pay it there.`);
          toast(`This request is for the ${its}. Switch to the ${its} ${DESKTOP ? 'in Settings' : 'at the top'} to pay it there.`, 'bad'); // the note under the form can be out of view
          return;
        }
        state.payWait = null;
        if (payee && payee !== link.address && !link.plain) { f.amt.value = ''; maxed = false; } // a request for somebody else never takes over the amount
        f.to.value = payee = link.address; if (link.amount) { f.amt.value = link.amount; maxed = false; }
        if (link.amountProblem) { f.amt.value = ''; f.amt.setAttribute('aria-invalid', 'true'); problem(link.amountProblem); }
        note = link.note ?? ''; $('#notehint').hidden = !note; $('#notehint').innerHTML = note ? `Request note: <b>${esc(note)}</b>` : '';
        summary(); look();
      };
      const asked = state.payLink ?? (state.payWait && !wrongNet(state.payWait) ? state.payWait : null);
      // Never on the other network (a testnet request must not become a mainnet payment), and an amount never goes to someone else.
      const draft = state.draft?.from === from && state.draft.on === on ? state.draft : null; state.draft = null;
      if (draft && (!asked || (!asked.amount && !asked.amountProblem && lower(draft.to.trim()) === asked.address))) { if (!asked) { f.to.value = draft.to; note = draft.note; $('#notehint').hidden = !note; $('#notehint').innerHTML = note ? `Request note: <b>${esc(note)}</b>` : ''; } f.amt.value = draft.amt; payee = lower(draft.to.trim()); summary(); look(); }
      if (asked) { state.payLink = null; fill(asked); if (!wrongNet(asked) && !asked.plain) toast('Filled in from the payment request. Check it before sending.'); }
      const fillMax = () => { f.amt.value = coins(left(fee())).replaceAll(',', ''); };
      const pickSpeed = k => { speedPick = k; for (const x of $$('#speed button')) x.setAttribute('aria-pressed', String(x.dataset.s === k)); if (maxed) fillMax(); summary(); };
      $('#speed').onclick = e => { const b = e.target.closest('[data-s]'); if (b) pickSpeed(b.dataset.s); };
      $('#max').onclick = () => { maxed = true; fillMax(); f.amt.removeAttribute('aria-invalid'); problem(''); summary(); };
      f.amt.addEventListener('input', () => { maxed = false; }); commaKey(f.amt);
      f.to.onchange = () => {
        const link = readLink(f.to.value); if (link) return fill({ ...link, plain: isAddress(lower(f.to.value.trim())) });
        const byName = state.book.find(c => c.name.toLowerCase() === f.to.value.trim().toLowerCase()); if (byName) f.to.value = byName.address;
        if (isAddress(lower(f.to.value.trim()))) payee = lower(f.to.value.trim());
        look();
      };
      f.oninput = e => { e.target.removeAttribute?.('aria-invalid'); problem(''); $('#done .k-state[data-kind=bad]')?.remove(); summary(); look(); };
      f.onreset = () => setTimeout(() => {
        note = payee = ''; maxed = false; $('#notehint').hidden = true;
        problem(''); f.to.removeAttribute('aria-invalid'); f.amt.removeAttribute('aria-invalid'); $('#done .k-state[data-kind=bad]')?.remove();
        pickSpeed('normal'); look();
      });
      f.onsubmit = async e => {
        e.preventDefault();
        if (document.querySelector('dialog[open]')) return; // a confirm screen is already open: one at a time
        if (isAddress(lower(f.to.value.trim()))) f.to.value = lower(f.to.value.trim());
        const link = readLink(f.to.value.trim()); if (link && wrongNet(link)) return fill(link);
        const to = link ? lower(link.address) : f.to.value.trim();
        // A problem points at its field: the field is marked, read out and focused, so keyboard users land on it.
        const at = (field, text) => { field.setAttribute('aria-invalid', 'true'); field.focus(); problem(text); };
        f.to.removeAttribute('aria-invalid'); f.amt.removeAttribute('aria-invalid');
        if (!to) return at(f.to, 'Enter an address, a nostra: link or a saved name.');
        const bad = addressProblem(to);
        if (bad && /^(web\+)?nostra:/i.test(to)) return at(f.to, strange(to) ? 'This request is for a network this wallet doesn’t know.' : 'This payment link can’t be read. It may have been cut short. Ask for a new one.');
        if (bad && /^https?:/i.test(to)) return at(f.to, 'This is a web link, not an address. Copy the Nostra address itself: 0x and 64 more characters.');
        if (bad && !/^0x/i.test(to) && !/^[0-9a-f]{40,}$/i.test(to)) return at(f.to, 'No saved contact has this name. Enter an address, a nostra: link or a saved name.');
        if (bad) return at(f.to, bad);
        if (to === me()) return at(f.to, 'That’s this account’s own address.');
        if (state.wrongNet) return blocked('Nothing can be sent now', esc(state.wrongNet), DESKTOP ? '<a class="btn sm" href="#/settings">Open Settings</a>' : ''); // only the desktop app can change its node
        if (state.online === false) {
          // Ask now instead of waiting for the next check: the node may be back already.
          try { await node.status(); } catch {
            blocked('The node isn’t answering', 'Nothing was sent.', '<button class="btn sm" type="button" data-again>Try again</button>');
            const again = $('#done [data-again]'); if (again) again.onclick = () => f.requestSubmit();
            return;
          }
          $('#done .k-state[data-kind=bad]')?.remove();
        }
        const amt = typedAmount(f.amt), v = toUnits(amt), fe = fee(), amtBad = amountProblem(amt, amt !== f.amt.value.trim());
        if (amtBad) return at(f.amt, amtBad);
        if (!state.account) return at(f.amt, 'Your balance hasn’t loaded yet. Try again in a moment.');
        if (state.account.keyChangeWaiting) return blocked('A key change is waiting', 'Your account’s new keys go in with the next block. Send this payment after that, in about a minute.');
        if (left(fe) === 0n && BigInt(state.account.balance) > 0n) return at(f.amt, spendable(state.account) <= 0n ? 'Your coins can’t be spent yet: they are in new mining rewards or in a payment that is still waiting.' : speedPick === 'fast' && left(minFee()) > 0n ? 'Your balance doesn’t cover the Fast fee. Choose Normal.' : 'Your balance doesn’t cover the fee.');
        if (left(fe) === 0n) return at(f.amt, faucetHere() ? 'There’s nothing to send yet. Receive coins, or get free ones from the faucet on the overview.' : 'There’s nothing to send yet. This account has no coins to spend on this network.');
        if (v > left(fe)) return at(f.amt, `That’s more than you can send now. You can send up to ${coins(left(fe))}.`);
        await loadPaid(true);
        if (document.querySelector('dialog[open]')) return;
        dialog(to, v, fe);
      };
      summary();
      // The first answer may still be on its way: the form works meanwhile, and fills in when it lands.
      if (!cachedAccount()) loadAccount().then(() => { noCoins(); summary(); }).catch(() => {});
    },
    async live() { try { await Promise.all([loadAccount(), loadPaid()]); } finally { summary(); } },
  };
}

// The address book: names for the addresses you pay.
// A small engraved stone tile whose pattern comes from the whole address (a hash of all 64 characters), so two
// addresses that only start and end alike still look different.

function addressBook() {
  let query = '', by = 'name';
  const mine = () => new Set([state.vault?.address, me(), ...state.accounts.map(a => a.address)].filter(Boolean));
  const twin = c => state.book.some(x => x.address !== c.address && cut(x.address, 10, 8) === cut(c.address, 10, 8));
  const row = c => `<li class="ct" data-a="${esc(c.address)}">${identicon(c.address)}
      <span class="who"><b>${esc(c.name)}</b><span class="mono${twin(c) ? ' whole' : ''}" title="${esc(c.address)}">${esc(twin(c) ? groups(c.address) : cut(c.address, 10, 8))} ${copyBtn(c.address, 'Copy address')}</span>${c.paid ? `<span class="paid">Paid ${when(c.paid / 1000)}</span>` : ''}</span>
      <span class="do"><button class="btn sm main" type="button" data-pay>${icon('send')} Pay</button><button class="btn sm ghost square" type="button" data-edit aria-label="Rename ${esc(c.name)}" title="Rename">${icon('edit')}</button><button class="btn sm ghost square" type="button" data-del aria-label="Remove ${esc(c.name)}" title="Remove">${icon('x')}</button></span></li>`;
  const draw = () => {
    const box = $('#book'); if (!box) return;
    $('#count').textContent = `${state.book.length} saved`;
    $('#tools').hidden = !state.book.length;
    if (!state.book.length) {
      box.innerHTML = `<div class="book-empty"><div class="tablet" aria-hidden="true"><img class="bk" src="ui/art/arcus.webp" alt="" loading="lazy" decoding="async"><img class="main" src="ui/art/volumina.webp" alt="" loading="lazy" decoding="async"><img class="coin" src="ui/art/denar.webp" alt="" loading="lazy" decoding="async"></div>
        <p>Save the addresses you pay. Send then knows them by name, and warns you about new ones and look-alikes.</p><button class="btn main" type="button" id="first">${icon('plus')} Add a contact</button></div>`;
      $('#first').onclick = () => openAdd(); return;
    }
    const list = sortBook(searchBook(state.book, query), by);
    box.innerHTML = list.length ? `<ul class="contacts">${list.map(row).join('')}</ul>` : `<p class="quiet">No contact matches “${esc(query)}”.</p>`;
  };
  const openAdd = () => { const f = $('#add'); f.classList.add('open'); $('#addtoggle').setAttribute('aria-expanded', 'true'); f.n.focus(); };
  // Live checks while typing an address: the length, a tick when it's right, a clear word when it isn't.
  const check = () => {
    const f = $('#add'), a = lower(f.a.value.trim()), hex = a.replace(/^0x/i, ''), out = $('#acheck');
    $('#acount').textContent = a ? `${Math.min(hex.length, 99)}/64` : '';
    f.a.closest('label').classList.toggle('ok', isAddress(a) && !mine().has(a));
    if (!a) { out.textContent = ''; out.className = 'say'; return; }
    if (isAddress(a) && mine().has(a)) { out.textContent = 'This is you: an address of this wallet.'; out.className = 'say warn'; return; }
    if (isAddress(a)) { const near = checkRecipient(state.book, a); out.textContent = near.kind === 'saved' ? `Already saved as “${near.contact.name}”.` : near.kind === 'lookalike' ? `Careful: it looks a lot like “${near.contact.name}”.` : 'A valid Nostra address.'; out.className = near.kind === 'new' ? 'say good' : 'say warn'; return; }
    out.textContent = hex.length < 64 && /^0x[0-9a-f]*$/.test(a) && !/^0x[0-9a-f]{40}$/i.test(a) ? `${64 - hex.length} more character${hex.length === 63 ? '' : 's'} to go.` : addressProblem(a);
    out.className = hex.length < 64 && /^0x[0-9a-f]*$/.test(a) && !/^0x[0-9a-f]{40}$/i.test(a) ? 'say' : 'say bad';
  };
  return {
    html: `${page({ title: 'Send', art: 'mint', alt: 'An engraved coin press with the words DVO CONSENTIVNT, two agree', la: 'Mitte', sub: 'Names for the addresses you pay. Kept on this device.' })}
      ${tabs('send', [['pay', 'New payment'], ['book', 'Address book']], 'book')}
      <section class="k-panel sheet book">
        <div class="sheet-h"><h3>${icon('book')} Address book</h3><span class="sub" id="count"></span>
          <span class="book-io"><button class="btn sm ghost" type="button" id="imp">${icon('in')} Import</button><button class="btn sm ghost" type="button" id="exp">${icon('out')} Export</button><input type="file" id="impf" accept=".json,.csv,.txt,application/json,text/csv" hidden></span></div>
        <button class="btn sm addtoggle" type="button" id="addtoggle" aria-expanded="false" aria-controls="add">${icon('plus')} Add contact</button>
        <form class="addbar" id="add" autocomplete="off">
          <label class="f-name">Name<input name="n" maxlength="40" required placeholder="Who is it?"></label>
          <label class="f-addr">Address<span class="fld"><input name="a" class="mono" placeholder="0x… (64 characters after 0x)" spellcheck="false" autocapitalize="none" required><span class="cnt" id="acount" aria-live="polite"></span><button class="in-btn" type="button" id="paste">Paste</button></span></label>
          <button class="btn main">Save</button>
          <p class="say" id="acheck" role="status"></p>
        </form>
        <div class="book-tools" id="tools"><label class="search">${icon('search')}<input id="q" type="search" placeholder="Search names and addresses" aria-label="Search contacts"></label>
          <div class="seg" role="group" aria-label="Sort"><button type="button" data-by="name" aria-pressed="true">Name</button><button type="button" data-by="paid" aria-pressed="false">Recently paid</button></div></div>
        <div id="book"></div>
      </section>`,
    run() {
      draw(); syncFiles().then(draw); // a contact saved in another tab shows here too
      const f = $('#add');
      $('#addtoggle').onclick = () => { const open = !f.classList.contains('open'); f.classList.toggle('open', open); $('#addtoggle').setAttribute('aria-expanded', String(open)); if (open) f.n.focus(); };
      f.a.addEventListener('input', check);
      $('#paste').onclick = async () => {
        try { f.a.value = (await navigator.clipboard.readText()).trim(); check(); f.a.focus(); }
        catch { f.a.focus(); toast('Your browser didn’t allow reading the clipboard. Press Cmd+V (Mac) or Ctrl+V to paste.'); }
      };
      f.onsubmit = async e => {
        e.preventDefault(); const say = $('#acheck');
        try {
          const a = lower(f.a.value.trim()); f.a.value = a;
          if (isAddress(a) && mine().has(a)) throw new Error('This is your own address, so there is no need to save it.');
          const near = checkRecipient(state.book, a);
          // Already saved under another name: ask before the old name is replaced.
          if (near.kind === 'saved' && near.contact.name !== f.n.value.trim() && f.n.value.trim()) {
            if (document.querySelector('dialog[open]')) return;
            const name = f.n.value.trim(), d = modal({ title: 'Rename this contact?', body: `<p>This address is already saved as “${esc(near.contact.name)}”. Rename it to “${esc(name)}”?</p><p class="hint mono">${esc(groups(a))}</p>`, foot: `<button class="btn" type="button" data-no>Keep “${esc(near.contact.name)}”</button><button class="btn main" type="button" data-yes>Rename</button>` });
            d.foot.querySelector('[data-no]').onclick = () => d.close();
            d.foot.querySelector('[data-yes]').onclick = async () => { try { state.book = renameContact(state.book, a, name); await saveBook(); d.close(); toast(`Renamed to “${nameFor(state.book, a) ?? name}”.`, 'good'); f.reset(); check(); draw(); } catch (err) { toast(err.message, 'bad'); } };
            return;
          }
          state.book = addContact(state.book, { name: f.n.value, address: a }); await saveBook();
          toast(near.kind === 'lookalike' ? `Saved. Note: it looks a lot like “${near.contact.name}”.` : `Saved “${nameFor(state.book, a) ?? f.n.value.trim()}”.`, near.kind === 'lookalike' ? '' : 'good');
          f.reset(); check(); draw(); f.n.focus();
        } catch (err) { say.textContent = err.message; say.className = 'say bad'; }
      };
      $('#q').addEventListener('input', e => { query = e.target.value; draw(); });
      $('#tools').onclick = e => { const b = e.target.closest('[data-by]'); if (!b) return; by = b.dataset.by; $$('#tools [data-by]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); draw(); };
      $('#exp').onclick = () => state.book.length ? download('nostra-contacts.json', exportContacts(state.book), 'application/json') : toast('There are no contacts to export yet.');
      $('#imp').onclick = () => $('#impf').click();
      $('#impf').onchange = async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        if (file.size > 1_000_000) return toast('That file is too big for a contacts list.', 'bad');
        try {
          const was = state.book, r = importContacts(was, await file.text());
          if (r.added) { state.book = r.book; try { await saveBook(); } catch (err) { state.book = was; throw err; } draw(); }
          toast(r.added ? `Added ${r.added} contact${r.added > 1 ? 's' : ''}${r.skipped ? `, skipped ${r.skipped} (already saved or not valid)` : ''}.` : r.skipped ? `Nothing was added. ${r.skipped} line${r.skipped > 1 ? 's were' : ' was'} skipped (already saved or not valid).` : 'There are no contacts in that file.', r.added ? 'good' : '');
        } catch (err) { toast(`The contacts weren’t saved: ${err.message}`, 'bad'); }
      };
      $('#book').onclick = async e => {
        const li = e.target.closest('.ct'); if (!li) return; const a = li.dataset.a, c = state.book.find(x => x.address === a); if (!c) return;
        if (e.target.closest('[data-pay]')) { state.payLink = { address: a, amount: '', plain: true }; location.hash = '#/send'; }
        else if (e.target.closest('[data-edit]')) {
          const d = modal({ title: 'Rename this contact', body: `<form id="rnf"><label>Name<input id="rn" maxlength="40" value="${esc(c.name)}" autocomplete="off"></label><p class="hint mono">${esc(groups(a))}</p><p class="say" role="status"></p></form>`, foot: '<button class="btn" type="button" data-no>Cancel</button><button class="btn main" form="rnf" data-yes>Save</button>' });
          d.foot.querySelector('[data-no]').onclick = () => d.close();
          d.el.querySelector('#rnf').onsubmit = async ev => { ev.preventDefault(); try { state.book = renameContact(state.book, a, d.el.querySelector('#rn').value); await saveBook(); d.close(); draw(); } catch (err) { const say = d.el.querySelector('.say'); say.textContent = err.message; say.className = 'say bad'; d.el.querySelector('#rn').focus(); } };
        } else if (e.target.closest('[data-del]')) {
          const d = modal({ title: `Remove “${c.name}”?`, body: `<p>The address stays on the chain; just this name is removed from this device.</p><p class="hint mono">${esc(groups(a))}</p>`, foot: '<button class="btn" type="button" data-no>Keep it</button><button class="btn danger main" type="button" data-yes>Remove</button>' });
          d.foot.querySelector('[data-no]').onclick = () => d.close();
          d.foot.querySelector('[data-yes]').onclick = async () => { const was = state.book; state.book = removeContact(was, a); try { await saveBook(); } catch (err) { state.book = was; return toast(`Nothing was removed: ${err.message}`, 'bad'); } d.close(); draw(); toast(`Removed “${c.name}”.`); };
        }
      };
    },
  };
}

// A screen that can't work without keys, in watch-only mode.
export function watchOnly(title, text) {
  return { html: `${page({ title, la: 'Specula', sub: text, art: 'janus', alt: 'An engraved Janus head, looking both ways' })}
      <div class="deck wo">
        <div class="k-panel sheet s7"><div class="sheet-h"><h3>${icon('key')} Sending needs the keys</h3><span class="tag wait">Watch only</span></div>
          <div class="sheet-b">
            <p class="wo-lead">This wallet only knows the address. Bring the keys back from the wallet’s 24 words, and this same address can send again.</p>
            <div class="row gap wo-acts"><a class="btn main" href="#/restore">Restore from 24 words</a><a class="btn" href="#/receive">Show the address</a></div>
          </div></div>
        <div class="k-panel sheet s5 rfacts"><div class="sheet-h"><h3>${icon('eye')} Still works here</h3></div>
          <ul class="facts">
            <li><span class="fi" aria-hidden="true">${icon('hist')}</span><div><b>Balance and history</b><p>The balance, payments and mining rewards of this address, live from the node.</p></div></li>
            <li><span class="fi" aria-hidden="true">${icon('recv')}</span><div><b>Getting paid</b><p>Anyone can still pay this address. Share it from the Receive screen.</p></div></li>
          </ul></div>
      </div>` };
}

// Both signatures, side by side. `s` comes from the key worker: sizes, bytes and whether each one checks out.
export function sigCards(s) {
  const card = (sig, math, note) => `<div class="sig"><h4>${esc(sig.name)} ${sig.valid ? '<span class="tag ok">Valid</span>' : '<span class="tag need">Doesn’t check out</span>'}</h4>
    <p class="math">${math}</p><p class="sub" style="margin-top:6px;font-size:12.5px">${note}</p>
    <dl class="kv" style="margin-top:8px"><div><dt>Signature</dt><dd>${kb(sig.signature.length / 2)}</dd></div><div><dt>Public key</dt><dd>${sig.key ? kb(sig.key.length / 2) : '—'}</dd></div></dl>
    <p class="bytes">${esc(sig.signature.slice(0, 400))}</p></div>`;
  return `<div class="sigs">${card(s.lattice, 'Lattice maths · FIPS 204', 'Fast and small. Checked by every node.')}${card(s.hash, 'Hash maths · FIPS 205', 'Rests on hashing alone, so it stands even if lattices fall.')}</div>`;
}

// RECEIVE
// One terminal command with this account's address in it, and a button that copies the whole line.
// The commands name the network wherever it isn't the one the `nostra` command joins by itself.
const cli = () => (here().cli ? ` ${here().cli}` : ''), onNet = () => (here().cli ? `on the ${here().label.toLowerCase()} ` : '');
const cmdRow = (title, text, command) => `<div class="mc-row"><div class="mc-t"><b>${title}</b><p>${text}</p></div>
  <div class="mc-cmd"><code>${esc(command)}</code><button class="btn sm" type="button" data-copy="${esc(command)}" aria-label="Copy the command: ${esc(title)}">Copy</button></div></div>`;
export function receive() {
  const draw = () => {
    const amt = typedAmount($('#amt')), units = amt ? toUnits(amt) : null, note = $('#note').value;
    const link = amt && !units ? me() : paymentLink(me(), units ? amt : '', note, here().id), asks = link !== me();
    let code = '', long = false;
    try { code = qrSvg(link, { label: `QR code for ${units ? `${coins(units)} to ` : ''}this account’s address` }); } catch { long = true; code = qrSvg(me(), { label: 'QR code for this account’s address' }); }
    $('#qr').innerHTML = code;
    // An amount that isn't valid (like 9 decimals) is never put in the code: say plainly that the code is the address alone.
    $('#linkline').innerHTML = long ? '<span class="bad">This note is too long for the code. Shorten it.</span> The code holds just the address, without the amount or note.' : amt && !units ? `The code holds just the address, without an amount${note.trim() ? ' or note' : ''}. Fix the amount above to add it.` : asks ? `The code is a payment request${units ? ` for <b>${amount(units)}</b>` : ''}${note.trim() ? `, with the note “${esc(note.trim())}”` : ''}. Opening the link fills in Send.<br><span class="mono linkout">${esc(link)}</span> ${copyBtn(link, 'Copy the payment link')}` : 'The code holds just the address.';
    $('#amtsay').textContent = amt ? amountProblem(amt, amt !== $('#amt').value.trim()) : '';
    if (amt && !units) $('#amt').setAttribute('aria-invalid', 'true'); else $('#amt').removeAttribute('aria-invalid');
  };
  return {
    html: `${page({ title: 'Receive', art: 'arca', alt: 'A stone chest, open, full of Nostra coins', la: 'Accipe', sub: 'Share this address or let someone scan the code. It’s fine to share.' })}
      <div class="deck">
        <div class="k-panel sheet s7"><div class="sheet-h"><h3>${icon('recv')} ${many() ? `${esc(accountName())}’s address` : 'Your address'}</h3><span class="tag ok">Public</span></div>
          <div class="sheet-b rcv">
            <div class="rcv-top">
              <div class="qr" id="qr"></div>
              <div class="rcv-addr"><p class="flabel">Address, in groups of four</p>${fullAddress(me())}</div>
              <div class="rcv-acts"><button class="btn main" type="button" data-copy="${esc(me())}">Copy address</button><button class="btn" id="save" type="button">Save QR code</button></div>
            </div>
            <div class="rcv-req">
              <p class="flabel">Ask for an amount <span>Optional</span></p>
              <div class="fgrid"><label>Amount<input id="amt" inputmode="decimal" placeholder="0.0" autocomplete="off"></label><label>Note<input id="note" maxlength="${NOTE_MAX}" placeholder="What it’s for" autocomplete="off"></label></div><p class="say bad" id="amtsay"></p>
              <p class="hint" id="linkline"></p>
            </div>
          </div></div>
        <div class="k-panel sheet s5 rfacts"><div class="sheet-h"><h3>${icon('doc')} Before you share it</h3></div>
          <ul class="facts">
            <li class="warn"><span class="fi" aria-hidden="true">${icon('shield')}</span><div><b>Only Nostra wallets can pay it</b><p>It starts with 0x, but it isn’t an Ethereum address. It has 64 characters after 0x. MetaMask, other Ethereum wallets and exchanges can’t send to it, because they can’t make post-quantum signatures.</p></div></li>
            <li><span class="fi" aria-hidden="true">${icon('pick')}</span><div><b>Mining rewards land here too</b><p>Blocks you mine pay this address. They can be spent after 20 more blocks.</p></div></li>
          </ul></div>
        <div class="k-panel sheet minecmd"><div class="sheet-h"><h3>${icon('pick')} Mine to this wallet</h3><span class="tag">${esc(here().label)}</span></div>
          <div class="sheet-b">
            <p class="mc-lead">Run a miner or a node on any computer and let it pay ${many() ? 'this account' : 'this wallet'}. The commands below carry this address. The keys stay here.</p>
            <div class="mc-rows">
              ${cmdRow('Mine', `Mines ${onNet()}to this address with all cores but one. Add <span class="mono">--threads 4</span> to choose.`, `nostra mine ${me()}${cli()}`)}
              ${cmdRow('Run a public node', `A full node others can connect to (open port ${here().port}).${seasonHere() ? ' It announces this address for node rewards.' : ' It mines nothing: it keeps the network strong.'}`, `nostra node --public${seasonHere() ? ` --reward ${me()}` : ''}${cli()}`)}
            </div>
            <p class="hint mc-foot">No <span class="mono">nostra</span> command yet? It installs with one line on Mac, Linux and Windows. See <a href="https://docs.nostra.sh/mine-in-the-terminal" target="_blank" rel="noopener">how to install it</a>.</p>
          </div></div>
        </div>
      </div>`,
    run() {
      commaKey($('#amt')); $('#amt').oninput = draw; $('#note').oninput = draw; draw();
      $('#save').onclick = () => { download(`nostra-address-${me().slice(-6)}.svg`, $('#qr').innerHTML, 'image/svg+xml'); toast('QR code saved.', 'good'); };
    },
  };
}

// HISTORY: payments (search, filter, labels, CSV, signature marks), charts and the network, as tabs.
export function history(tab = 'payments') {
  if (!['payments', 'charts', 'network'].includes(tab)) tab = 'payments';
  let kind = 'all', text = '', inner = null, ready = false;
  const all = () => state.account?.payments ?? [];
  const blocks = () => state.account?.mined?.blocks ?? [];
  const reserve = () => reserveOf(state.account);
  // Bridge payouts join the list under All and Received, found by "bridge", the lock, the block, the amount or the lock's tx.
  const creditMatch = c => {
    const q = text.trim().toLowerCase().replace(/^\+/, '').replaceAll(',', '');
    return !q || [String(c.lock), `lock ${c.lock}`, String(c.paidAtBlock), coins(c.nUnits).replaceAll(',', ''), c.robinhoodTx ?? '', c.holder ?? '', 'received from the bridge', 'robinhood'].some(v => String(v).toLowerCase().includes(q));
  };
  // Mined blocks join the list under All and Mined; the other filters are about payments only.
  const minedMatch = b => {
    const q = text.trim().toLowerCase().replace(/^0x/, '').replaceAll(',', '');
    return !q || [String(b.height), b.id, state.labels[b.id] ?? '', `block reward #${b.height}`, 'block found', 'mining reward', 'mined'].some(v => String(v).toLowerCase().includes(q));
  };
  // What mining has paid this address: every block it mined, and the rewards of the ones the node lists (the newest 50).
  const earned = () => {
    const list = blocks(), count = Number(state.account?.mined?.count ?? list.length);
    if (!list.length) return '';
    const sum = list.reduce((n, b) => n + BigInt(b.reward ?? 0), 0n), tip = Number(state.status?.height ?? 0);
    const young = tip ? list.filter(b => MATURE - (tip - b.height) > 0).length : 0;
    return `<span class="dir mined">${icon('pick')}</span><span><b>${nf(count)} block${count === 1 ? '' : 's'} mined</b> by this address. ${count > list.length ? `The newest ${nf(list.length)} paid` : count === 1 ? 'It paid' : 'They paid'} <b class="amt-in">+${coins(sum, 4)}${NM}</b>.${young ? ` ${list.length === 1 ? 'It unlocks' : young === list.length ? 'They unlock' : `${nf(young)} of them unlock${young === 1 ? 's' : ''}`} within 20 blocks.` : ''}</span>`;
  };
  const pick = () => {
    const paid = paidOf(state.account);
    let pays = kind === 'mined' ? [] : filterPayments(all(), me(), { kind, text, labels: state.labels, who: whoIs });
    // A payment the bridge made is found by the bridge's words too ("bridge", its lock, the lock's tx).
    if (text.trim() && paid.size && kind !== 'mined') {
      const seen = new Set(pays.map(p => p.id));
      pays = [...pays, ...filterPayments(all(), me(), { kind, labels: state.labels, who: whoIs }).filter(p => !seen.has(p.id) && p.from !== me() && paid.has(p.id) && creditMatch(paid.get(p.id)))];
    }
    const mined = ['all', 'mined', 'labelled'].includes(kind) ? blocks().filter(minedMatch).filter(b => kind !== 'labelled' || state.labels[b.id]) : [];
    const credits = kind === 'all' || kind === 'in' ? reserve().filter(creditMatch) : [];
    return { pays, mined, credits, rows: [...pays.map(p => ({ p, br: p.from === me() ? null : paid.get(p.id), t: p.time ?? Infinity })), ...mined.map(b => ({ b, t: b.time ?? 0 })), ...credits.map(c => ({ c, t: c.paidAtTime }))].sort((x, y) => y.t - x.t) };
  };
  const draw = () => {
    if (!ready) return;
    const { rows } = pick(), total = all().length + blocks().length + reserve().length;
    if ($('#list')) $('#list').innerHTML = table(rows, total, { kind, text });
    if ($('#count')) $('#count').textContent = !total ? '' : rows.length === total ? `${nf(total)} ${total === 1 ? 'entry' : 'entries'}` : `${nf(rows.length)} of ${nf(total)}`;
    if ($('#csv')) $('#csv').disabled = !rows.length;
    if ($('#earn')) { const say = kind === 'all' || kind === 'mined' ? earned() : ''; $('#earn').hidden = !say; $('#earn').innerHTML = say; }
    checkIncoming(all());
  };
  if (tab === 'charts') inner = chartsTab();
  if (tab === 'network') inner = networkTab();
  const kinds = [['all', 'All'], ['in', 'Received'], ['out', 'Sent'], ['mined', 'Mined'], ['waiting', 'Waiting'], ['labelled', 'With a note']];
  return {
    html: `${page({ title: 'History', art: 'sundial', alt: 'An engraved sundial with a keyhole', la: 'Annales', sub: tab === 'network' ? 'How the whole network is doing.' : here().id === 'mainnet' ? 'Your newest payments, mined blocks and bridge payouts, up to 50 of each. Incoming signatures are checked here.' : 'Your newest payments and mined blocks, up to 50 of each, as the node lists them. Incoming signatures are checked here.' })}
      ${tabs('history', [['payments', 'Payments'], ['charts', 'Charts'], ['network', 'Network']], tab)}
      ${inner ? inner.html : `<div class="hx"><div class="tools hx-tools">
          <label class="search">${icon('search')}<input id="q" type="search" placeholder="Search address, note, amount, block or id" autocomplete="off" spellcheck="false" aria-label="Search history"></label>
          <div class="seg" id="filter" role="group" aria-label="Show">${kinds.map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${k === 'all'}">${t}</button>`).join('')}</div>
          <span class="hx-end"><span class="sub" id="count" aria-live="polite"></span><button class="btn sm" id="csv" type="button" disabled>${icon('save')} Export CSV</button></span></div>
        <p class="hx-earn" id="earn" hidden></p>
        <div class="k-panel hx-list" id="list">${loading('Loading your history…')}</div><p class="hint hx-foot">Open a payment or a mined reward to see its confirmations, both signatures and your private note.</p></div>`}`,
    run(onEnd) {
      if (inner) return inner.run?.(onEnd);
      $('#filter').onclick = e => {
        const b = e.target.closest('[data-f]'); if (!b) return;
        kind = b.dataset.f; for (const x of $('#filter').children) x.setAttribute('aria-pressed', x === b);
        draw();
      };
      $('#q').oninput = e => { text = e.target.value; draw(); };
      if ($('#q').clientWidth < 330) $('#q').placeholder = 'Search address, note or block';
      $('#list').onclick = e => {
        if (!e.target.closest('#clearq')) return;
        text = ''; kind = 'all'; $('#q').value = '';
        for (const x of $('#filter').children) x.setAttribute('aria-pressed', x.dataset.f === 'all');
        draw(); $('#q').focus();
      };
      $('#csv').onclick = () => {
        const { pays, mined, credits, rows } = pick();
        download(`nostra-history-${me().slice(-6)}-${new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.csv`, '\ufeff' + paymentsCsv(pays, me(), state.labels, mined, credits), 'text/csv');
        toast(`Saved ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} as CSV.`, 'good');
      };
    },
    async live() { if (inner) return inner.live?.(); await loadPaid(); if (cachedAccount() && !ready) { ready = true; draw(); } await loadAccount(); ready = true; draw(); },
  };
}

// One payment, at #/tx/<id>: what it was, how settled it is, every detail, both signatures and a private note.
// A reward for a block this address mined opens here too, under the block's id.
const FAUCET_IDS = 'nostra-faucet-ids'; // payments this device asked the faucet for, so they can be named
// Kept per address, so the note leaves with its wallet (state.js: forgetFaucet). The list without an address is the
// older, shared one: still read, no longer written.
const idList = key => { try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; } };
const faucetIds = () => [...idList(`${FAUCET_IDS}:${me()}`), ...idList(FAUCET_IDS)];
export const rememberFaucet = id => { try { const key = `${FAUCET_IDS}:${me()}`; if (id && !faucetIds().includes(id)) localStorage.setItem(key, JSON.stringify([id, ...idList(key)].slice(0, 40))); } catch { /* not kept; the payment still shows as received */ } };
// One stone per confirmation. On the testnet seven make a course. On mainnet a hundred make a wall, laid course by
// course, with the count in words beside it. The words say the same for screen readers.
const about = blocks => { const m = Math.max(1, Math.round(blocks * here().blockSeconds / 60)); return m < 60 ? `${m} minute${m === 1 ? '' : 's'}` : `${Math.floor(m / 60)} h ${m % 60} min`; };
function settled(conf, extra = '') {
  const F = finalHere(), all = Math.max(0, Number(conf) || 0), n = Math.min(F, all);
  const words = !n ? 'Waiting for a block' : n >= F ? 'Final' : `${n} of ${F} confirmations`;
  const more = extra || (!n ? 'It lands with the next block, in about a minute.' : n >= F ? `${nf(all - 1)} blocks are built on it.` : F > 7 ? `Each new block adds one. Final at ${F}, in about ${about(F - n)}.` : 'Each new block adds one. Final at seven.');
  return `<div class="stones${F > 7 ? ' wall' : ''}" role="img" aria-label="${words}">${Array.from({ length: F }, (_, i) => `<i${i < n ? ` class="on${i === n - 1 && n < F ? ' new' : ''}"` : ''}></i>`).join('')}</div><p class="tx-say"><b>${words}</b><span>${more}</span></p>`;
}
const stateTag = conf => (Number(conf) >= finalHere() ? '<span class="tag ok">Final</span>' : Number(conf) > 0 ? `<span class="tag wait">${Number(conf)} of ${finalHere()}</span>` : '<span class="tag wait">Waiting</span>');
// An address, shown short (its start and its end; in full on hover, and the copy button copies all of it). This
// account is marked "You", a saved or own name is shown above it.
function party(label, a) {
  const mine = a === me(), own = ownAccount(a), name = own ? own.name : mine ? accountName() : nameFor(state.book, a);
  return `<div><dt>${label}</dt><dd class="hx-copy"><span class="tx-who">${name ? `<b>${esc(name)}</b>` : ''}<span class="mono" title="${esc(a)}">${esc(cut(a, 12, 10))}</span>${mine || own ? `<span class="tag you">${mine ? 'You' : 'Your account'}</span>` : ''}</span>${copyBtn(a, `Copy the ${label.toLowerCase()} address`)}</dd></div>`;
}
const blockRow = (height, time) => `<div><dt>Block</dt><dd id="txblock"${height ? '' : ' data-waiting="1"'}>${height ? `${explorerAt('block/x') ? `<a class="more" href="${esc(explorerAt(`block/${height}`))}" target="_blank" rel="noopener">${nf(height)}</a>` : nf(height)}${time ? ` · ${full(time)}` : ''}` : 'Not in a block yet'}</dd></div>`;
const noteForm = id => `<form class="labelf tx-note" id="lab"><div class="inwrap"><input name="l" aria-label="Private note" maxlength="60" value="${esc(state.labels[id] ?? '')}" placeholder="Rent, lunch, invoice 12…" autocomplete="off"><button class="in-btn">Save</button></div><p class="hint">Kept on this device only. It names this payment in your history.</p></form>`;
const linkTo = id => `${DESKTOP ? 'https://wallet.nostra.sh/' : `${location.origin}${location.pathname}`}#/tx/${id}`;

export function payment(id) {
  const from = window.history.state?.txFrom; // the list this was opened from, when it was opened from one
  const backName = h => (h.startsWith('#/overview') ? 'Overview' : h.startsWith('#/send') ? 'Send' : 'History');
  let p = null, b = null, gone = false; // `gone`: this page was left, and another payment may be on screen by now
  const minedOf = () => (state.account?.mined?.blocks ?? []).find(x => x.id === id) ?? null;
  const confs = () => (b ? Math.max(0, Number(state.status?.height ?? b.height) - b.height + 1) : p?.height ? Math.max(Number(p.confirmations) || 0, confOf(p)) : 0); // the node's last word, and the blocks since
  const ripe = () => { const tip = Number(state.status?.height ?? 0), left = tip ? MATURE - (tip - b.height) : 0; return left > 0 ? `The reward can be spent in ${left} block${left === 1 ? '' : 's'}.` : 'The reward can be spent.'; };
  const paint = () => {
    if ($('#txset')) $('#txset').innerHTML = settled(confs(), b ? ripe() : '');
    if ($('#txtag')) $('#txtag').innerHTML = stateTag(confs());
    if (p && $('#txblock')?.dataset.waiting && p.height) $('#txblock').closest('div').outerHTML = blockRow(p.height, p.time);
    if (p?.height && $('#txout')?.hidden) $('#txout').hidden = false;
  };
  // One big card says everything about the payment: what it was, the amount, how settled it is, who paid whom and
  // its id. Its links (explorer, copy link, send back) sit in the card's own top row, not in a box
  // below. Under it, boxes of their own: the private note, the signatures.
  const card = ({ kind, amt, line = '', rows, actions = '' }) => `<div class="sheet-h tx-head"><h3>${kind}</h3><span id="txtag"></span>${actions}</div>
    <div class="sheet-b">${amt}${line ? `<div class="sub tx-with">${line}</div>` : ''}<div class="tx-set" id="txset" aria-live="polite"></div><dl class="kv hx-kv txp-kv">${rows}</dl></div>`;
  const idRow = (label, hex) => `<div><dt>${label}</dt><dd class="hx-copy"><span class="mono" title="0x${esc(hex)}">${esc(cut(`0x${hex}`, 12, 10))}</span>${copyBtn(`0x${hex}`, `Copy the ${label.toLowerCase()}`)}</dd></div>`;
  const boxes = () => { $('#notep').innerHTML = `<div class="sheet-h"><h3>Private note</h3></div><div class="sheet-b">${noteForm(id)}</div>`; };
  const acts = (to, sendWord, ext) => `<div class="tx-acts" role="group" aria-label="Links">${to ? `<button class="btn sm main" type="button" data-send="${esc(to)}">${icon('send')} ${sendWord}</button>` : ''}${ext ? `<a class="btn sm" id="txout" href="${esc(ext)}" target="_blank" rel="noopener"${b || p.height ? '' : ' hidden'}>${icon('ext')} Open in explorer</a>` : ''}<button class="btn sm" type="button" data-copy="${esc(linkTo(id))}">${icon('copy')} Copy link</button></div>`;
  const wire = () => {
    if ($('#lab')) $('#lab').onsubmit = async e => {
      e.preventDefault(); const l = cleanLabel(e.target.l.value);
      if (l) state.labels[id] = l; else delete state.labels[id];
      try { await saveLabels(); toast(l ? 'Note saved.' : 'Note removed.', 'good'); } catch (err) { toast(`The note wasn’t saved: ${err.message}`, 'bad'); }
    };
    const s = $('[data-send]'); if (s) s.onclick = () => { state.payLink = { address: s.dataset.send, amount: '', plain: true }; location.hash = '#/send'; };
  };
  return {
    // No picture header here: the payment's own card is the top of the page.
    html: `<a class="back txp-back" href="${esc(String(from ?? '#/history').startsWith('#/') ? from ?? '#/history' : '#/history')}">${icon('back')} ${esc(backName(from ?? '#/history'))}</a>
      <div class="txp tx"><section class="k-panel sheet" id="one">${loading()}</section>
      <div class="k-panel sheet" id="notep" hidden></div>
      <div class="k-panel sheet" id="sigp" hidden><div class="sheet-h"><h3>${icon('key')} Signatures</h3><span id="sigtag"></span></div><div class="sheet-b" id="sig"></div></div></div>`,
    async run(onEnd) {
      onEnd?.(() => { gone = true; });
      // Back is one step back in the browser's own history, so the list is where it was left.
      const back = $('#view .back'); if (back && from) back.onclick = e => { e.preventDefault(); window.history.back(); };
      // The node's own words are written for people; anything else (a broken reply, a bug) gets a plain line instead.
      const plain = (e, fallback) => (e && typeof e.status === 'number' && e.message ? e.message : fallback);
      const ID = /^[0-9a-f]{64}$/.test(id);
      const missing = () => {
        const url = ID ? explorerAt(`tx/${id}`) : '';
        $('#one').innerHTML = emptyState({ title: 'This payment isn’t in this wallet', text: ID ? 'The node doesn’t list a payment with this id for this wallet. It may belong to another network, or the link may have been cut short.' : 'This link doesn’t hold a full payment id. It may have been cut short.', action: `${url ? `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">${icon('ext')} Look it up in the explorer</a>` : ''}<a class="btn sm ghost" href="#/history">Back to History</a>` });
      };
      if (!ID) return missing();
      b = minedOf();
      if (!b) {
        try { [p] = await Promise.all([node.payment(id), loadPaid()]); } catch (e) {
          if (gone) return;
          if (e?.status !== 404 && e?.status !== 400) { if ($('#one')) { $('#one').innerHTML = '<div class="sheet-b" id="onefail"></div>'; tryAgain($('#onefail'), { title: 'This payment didn’t load', text: plain(e, 'The node didn’t answer properly.'), again: () => go(location.hash) }); } return; }
          // not a payment: it may be a block this address mined, once the account's list is here
          if (!state.account) await loadAccount().catch(() => {});
          b = minedOf();
        }
      }
      if (gone || !$('#one')) return;
      if (!b && !p) return missing();
      $('#notep').hidden = false; $('#sigp').hidden = false;
      if (b) {
        $('#one').innerHTML = card({ kind: `<span class="dir mined">${icon('pick')}</span> Block reward #${nf(b.height)}`, amt: `<div class="balfig tx-amt amt-in">+${coins(b.reward)}${NM}${testTag()}</div>`, line: `For mining block ${nf(b.height)} to this address.`,
          rows: `<div><dt>Type</dt><dd>Block reward</dd></div><div><dt>From</dt><dd>The block itself: new coins, made by its proof of work</dd></div>${party('To', me())}${idRow('Block id', b.id)}
            <div><dt>Fee</dt><dd class="num">None</dd></div>${blockRow(b.height, b.time)}`, actions: acts('', '', explorerAt(`block/${b.height}`)) });
        boxes();
        $('#sig').innerHTML = '<p class="sub">A mining reward is made by the block itself, so it carries no signatures. Every node checks the block’s proof of work instead.</p>';
        paint(); wire(); return;
      }
      const out = p.from === me(), self = out && p.to === me(), inn = !out && p.to === me(), keys = p.kind === 'keyChange', other = out ? p.to : p.from, paid = inn && paidOf(state.account).has(id), trap = inn && !paid && poses(p) ? checkTo(p.from) : null;
      const kind = keys ? 'Key change' : self ? 'To yourself' : out ? 'Sent' : paid ? 'From the bridge' : inn ? (faucetIds().includes(id) ? 'Faucet gift' : 'Received') : 'Payment';
      const who = whoIs(other), withLine = keys ? `This account moved to new keys, generation ${esc(p.generation)}.` : self ? 'From this account to itself.' : !out && !inn ? 'This payment isn’t one of this account’s. It is shown as the node lists it.'
        : `${out ? 'To' : 'From'} ${who ? `<b>${esc(who)}</b>` : `<span class="mono">${esc(cut(other, 10, 8))}</span>`}`;
      $('#one').innerHTML = card({ kind: `${keys ? `<span class="dir">${icon('key')}</span>` : dirIcon(out)} ${kind}`,
        amt: keys ? '<div class="balfig tx-amt tx-word">New keys</div>' : `<div class="balfig tx-amt${inn ? ' amt-in' : ''}">${self ? '' : out ? '−' : inn ? '+' : ''}${coins(p.amount)}${NM}${testTag()}</div>`,
        line: trap ? `<div class="note bad-note"><div><b>Careful: a look-alike address sent this</b>It looks like ${trap.paid ? `<span class="mono">${esc(cut(trap.paid, 10, 8))}</span>, which you paid before` : `“${esc(trap.contact.name)}” in your address book`}, but ${trap.differs} character${trap.differs > 1 ? 's differ' : ' differs'}. Don’t copy it for a payment.</div></div>` : keys || self || (!out && !inn) ? withLine : '',
        rows: `<div><dt>Type</dt><dd>${kind}</dd></div>${party(keys ? 'Account' : 'From', p.from)}${keys ? '' : party('To', p.to)}${idRow('Payment id', p.id)}
          <div><dt>Fee</dt><dd class="num">${amount(p.fee)}</dd></div>${blockRow(p.height, p.time)}<div><dt>Payment number</dt><dd class="num">${esc(p.nonce)}</dd></div>`,
        actions: acts(keys || self || trap || paid || (!out && !inn) ? '' : other, out ? 'Send to this address' : 'Send back', explorerAt(`tx/${id}`)) });
      boxes();
      paint(); wire();
      if (keys) { $('#sig').innerHTML = '<p class="sub">A key change is signed by the keys it replaces. Every node checks those signatures before the change enters a block.</p>'; return; }
      if (!node.features.signedPayments) { $('#sig').innerHTML = '<p class="sub">This node can’t return the signed payment, so the signatures can’t be shown.</p>'; return; }
      $('#sig').innerHTML = loading('Checking both signatures on this device…');
      let view;
      try {
        const s = await node.signed(id);
        view = await ask('verify', { hex: s.payment, network: net(), keys: s.keys });
      } catch (e) {
        if (gone) return;
        tryAgain($('#sig'), { text: plain(e, 'The signatures couldn’t be checked right now.'), again: () => go(location.hash) });
        return;
      }
      if (gone || !$('#sig')) return;
      // What was signed, read from the payment's own bytes, next to what the node listed. They must be the same.
      const own = await ownView(view, p);
      if (gone || !$('#sig')) return;
      const r = verdict(view, p, own);
      views.set(id, { view, own }); checked.set(id, 'checked');
      const KEYS = {
        payment: 'The payment carries the sender’s keys, and the sender’s address is made from them.',
        address: 'The chain keeps the sender’s keys, and they match the sender’s address.',
        node: own ? 'This account changed keys. The node named these keys, and this wallet knows them as its own.' : Number(p.generation) > 0 ? 'The sender changed keys, so these keys come from the node. This device can’t tie them to the address.' : 'The keys the node sent don’t match the sender’s address.',
        none: 'The node didn’t send the sender’s keys, so the signatures can’t be checked.',
      };
      const row = (t, mine, theirs, show) => `<div><dt>${t}</dt><dd class="hx-copy">${show}${mine === theirs ? '' : ' <span class="tag need">Not what the list says</span>'}</dd></div>`;
      $('#sigtag').innerHTML = r.ok ? '<span class="tag ok">✓✓ Both check out</span>' : r.unproven ? '<span class="tag wait">Keys from the node</span>' : '<span class="tag need">Doesn’t check out</span>';
      $('#sig').innerHTML = `<p class="${r.ok || r.unproven ? 'sub' : 'bad'}">${r.ok
        ? `Both signatures were made by ${own ? 'this wallet’s own keys' : 'the sender’s keys'}, for exactly the details below. This doesn’t say the coins arrived: the confirmations above do.`
        : r.unproven ? 'Both signatures check out for exactly the details below, but with keys the node named: the sender changed keys, and this device can’t tie those keys to the sender’s address yet. So this isn’t proof that the sender signed it.'
        : !r.keysOk ? `${KEYS[view.keysFrom] ?? KEYS.none} Don’t rely on this payment.`
        : !r.sigs ? 'A signature doesn’t check out against the sender’s keys. Don’t rely on this payment.'
        : `What was signed differs from what the node lists (${esc(r.differs.join(', ').toLowerCase() || 'id')}). Don’t rely on this payment.`}</p>
        <div class="tx-sig"><div><p class="flabel">Signed details</p>
        <dl class="kv hx-kv">${row('From', view.from, p.from, `<span class="mono">${esc(cut(view.from, 10, 8))}</span>`)}${row('To', view.to, p.to, `<span class="mono">${esc(cut(view.to, 10, 8))}</span>`)}${row('Amount', String(view.amount), String(p.amount), amount(view.amount))}${row('Fee', String(view.fee), String(p.fee), amount(view.fee))}</dl>
        <p class="hint mt">${esc(KEYS[view.keysFrom] ?? KEYS.none)}</p></div>
        <div>${sigCards(view)}</div></div>`;
    },
    // Each new block: the stones fill in, and a waiting payment gets its block.
    async live() {
      if (b) return paint();
      if (!p) return;
      if (p.height && Number(p.confirmations) > finalHere()) return paint(); // final: only the count of blocks on it goes on
      try { const now = await node.payment(id); if (gone) return; p = now; } catch (e) {
        if (gone) return;
        if (e?.status === 404 && !p.height && $('#txset')) $('#txset').innerHTML = '<p class="tx-say"><b>The node no longer has this payment</b><span>It may have been replaced, or it may still go in. Look in History before you send again.</span></p>';
        return;
      }
      paint();
    },
  };
}
