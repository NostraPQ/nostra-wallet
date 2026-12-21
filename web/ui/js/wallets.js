// The Wallets sheet: the one place in the app for everything about wallets.
// Desktop: a centred panel over a dimmed page; phones: a bottom sheet. Esc, the backdrop and the browser's Back
// button close it, and focus stays inside while it is open (a modal <dialog>).
// View 1: the open wallet as a header card (copy, rename, more), its accounts, the other wallets, Add a wallet,
//         and a footer with Settings and Log out.
// View 2: the four ways to add a wallet. Picking one closes the sheet and goes on as a plain page in the app.
// View 3: the password for a wallet that is still locked, asked when switching to it. The screen stays put.
import { coins, cut } from '../../core/money.js';
import { $, copyText, download, esc, eyes, icon, toast } from './dom.js';
import { ask, isUnlocked } from './keys.js';
import { accountActs, amount, go, host, isWatch, me, node, shownAccounts, state, thisWallet } from './state.js';
import { sigil } from './sigil.js';
import { idbGet } from './idb.js';

let d = null, pushed = false, after = null, view = 'list';
let findSaid = {}; // what the last "Find used accounts" said, shown under the accounts until the sheet closes

const tick = () => `<span class="ws-tick" aria-hidden="true">${icon('check')}</span>`;
// the balance the app already knows shows at once; the node's fresh answer replaces it
// What the node last said for each address. A row shows it at once and is corrected as soon as the node answers again.
const known = new Map(); // address -> { balance, coming } in units, as BigInt
addEventListener('networkchange', () => known.clear()); // each network has balances of its own
const sum = list => list.reduce((n, a) => n + (known.get(a)?.balance ?? 0n), 0n);
const comingLine = units => (units > 0n ? `<small class="ws-in">+${coins(units, 4)} coming</small>` : '');
const balText = addr => { const k = known.get(addr); return k ? `${amount(k.balance, 4)}${comingLine(k.coming)}` : '<span class="ws-wait"></span>'; };
const bal = addr => `<span class="ws-bal" data-bal="${esc(addr)}">${balText(addr)}</span>`;
// The open wallet's card shows all its coins: every account made from its words, the hidden ones too.
const allMine = () => (isWatch() || state.accounts.length < 2 ? [] : state.accounts.map(a => a.address));
const totalText = list => (list.every(a => known.has(a)) ? `${amount(sum(list), 4)}<small>in ${list.length} accounts</small>${comingLine(list.reduce((n, a) => n + known.get(a).coming, 0n))}` : '<span class="ws-wait"></span>');
const kindLine = w => (w.kind === 'watch' ? 'Watch only' : esc(cut(w.address, 6, 4)));
// a watched address is named after itself by default; its short address isn't shown twice then
const named = (w, addr) => String(w?.name ?? '').toLowerCase().includes(String(addr).slice(0, 6).toLowerCase());

function listView() {
  const cur = thisWallet() ?? { id: state.wallets.current, name: isWatch() ? 'Watching' : 'This wallet', kind: isWatch() ? 'watch' : 'keys', address: state.vault?.address ?? '' };
  const watch = isWatch(), many = isUnlocked() && state.info?.kind === 'phrase';
  const accts = watch ? [] : shownAccounts();
  const hidden = watch ? [] : state.accounts.filter(a => a.hidden && a.index !== state.active);
  const others = state.wallets.list.filter(w => w.id !== cur.id);
  const main = me() || cur.address;
  // the account in use was just read by the screen behind the sheet: show that number at once
  if (state.account && state.accountFor) known.set(state.accountFor, { balance: BigInt(state.account.balance ?? 0), coming: known.get(state.accountFor)?.coming ?? 0n });
  return `
    <div class="ws-h"><h2 id="ws-title">Wallets</h2><button class="ws-x" type="button" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="ws-b">
      <section class="ws-card" aria-label="Open wallet">
        <span class="ws-pic">${sigil(main, 44)}</span>
        <div class="ws-t"><b>${esc(cur.name)}</b><span class="ws-addr">${named(cur, main) ? '' : `<span class="mono">${esc(cut(main, 6, 4))}</span>`}<button class="ws-ib" type="button" data-copy="${esc(main)}" aria-label="Copy the address" title="Copy the address">${icon('copy')}</button>${host.multi ? `<button class="ws-ib" type="button" data-wren="${esc(cur.id)}" aria-label="Rename this wallet" title="Rename this wallet">${icon('edit')}</button>` : ''}</span><span class="ws-note">${watch ? 'Watch only. No keys here.' : host.kind === 'desktop' ? 'Keys stay on this computer.' : 'Website wallet. Keys stay in this browser.'}</span></div>
        ${allMine().length ? `<span class="ws-bal" data-total>${totalText(allMine())}</span>` : bal(main)}
        <button class="ws-more" type="button" data-more="${esc(cur.id)}" aria-label="More for ${esc(cur.name)}" aria-haspopup="menu">${icon('more')}</button>
      </section>
      ${accts.length ? `<p class="ws-lab">Accounts</p><div class="ws-rows" role="group" aria-label="Accounts">${accts.map(a => { const on = a.index === state.active; return `<div class="ws-wrow ws-arow"><button class="ws-row${on ? ' on' : ''}" type="button" data-i="${a.index}" aria-current="${on}"><span class="ws-pic">${sigil(a.address, 32)}</span><span class="ws-t"><b>${esc(a.name)}</b><span class="mono">${esc(cut(a.address, 6, 4))}</span></span>${bal(a.address)}${on ? tick() : '<span class="ws-tick"></span>'}</button><button class="ws-more" type="button" data-amore="${a.index}" aria-label="More for ${esc(a.name)}" aria-haspopup="menu">${icon('more')}</button></div>`; }).join('')}
        ${many ? `<button class="ws-row ws-quiet" type="button" data-addacct><span class="ws-pic ws-plus">${icon('plus')}</span><span class="ws-t"><b>Add an account</b></span></button>
        <button class="ws-row ws-quiet" type="button" data-find><span class="ws-pic ws-plus">${icon('search')}</span><span class="ws-t"><b>Find used accounts</b><span>Brings back accounts made from your 24 words</span></span></button>` : ''}</div>
        <p class="say ws-say${findSaid.good ? ' good' : findSaid.bad ? ' bad' : ''}" id="ws-find" role="status">${esc(findSaid.text ?? '')}</p>` : ''}
      ${hidden.length ? `<p class="ws-lab">Hidden accounts (${hidden.length})</p><div class="ws-rows" role="group" aria-label="Hidden accounts">${hidden.map(a => `<div class="ws-wrow ws-hrow"><div class="ws-row ws-still"><span class="ws-pic">${sigil(a.address, 32)}</span><span class="ws-t"><b>${esc(a.name)}</b><span class="mono">${esc(cut(a.address, 6, 4))}</span></span>${bal(a.address)}</div><button class="ws-show" type="button" data-ashow="${a.index}" aria-label="Show ${esc(a.name)} again">Show again</button></div>`).join('')}</div>` : ''}
      ${others.length ? `<p class="ws-lab">Other wallets</p><div class="ws-rows" role="group" aria-label="Other wallets">${others.map(w => `<div class="ws-wrow"><button class="ws-row" type="button" data-w="${esc(w.id)}"><span class="ws-pic">${sigil(w.address, 32)}</span><span class="ws-t"><b>${esc(w.name)}</b><span class="mono">${kindLine(w)}</span></span>${bal(w.address)}</button><button class="ws-more" type="button" data-more="${esc(w.id)}" aria-label="More for ${esc(w.name)}" aria-haspopup="menu">${icon('more')}</button></div>`).join('')}</div>` : ''}
      ${host.multi ? `<button class="btn main ws-add" type="button" data-view="add">${icon('plus')} Add a wallet</button>` : ''}
    </div>
    <div class="ws-f"><button class="ws-fb" type="button" data-settings>${icon('gear')} Settings</button><button class="ws-fb" type="button" data-logout>${icon('lock')} Log out</button></div>`;
}

const WAYS = [['create', 'plus', 'Make a new wallet', 'New 24 words and a password'], ['restore', 'key', 'Restore from 24 words', 'Bring back a wallet you already have'],
  ['import', 'doc', 'Open a wallet file', 'A copy saved from a Nostra wallet'], ['watch', 'eye', 'Watch an address', 'Follow it, with no keys here']];
function addView() {
  return `
    <div class="ws-h"><button class="ws-x ws-back" type="button" data-view="list" aria-label="Back to wallets">${icon('back')}</button><h2 id="ws-title">Add a wallet</h2><button class="ws-x" type="button" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="ws-b"><p class="ws-lead">It sits next to your other wallets ${host.kind === 'desktop' ? 'on this computer' : 'in this browser'}, with its own 24 words and its own password.</p>
      <div class="ws-rows">${WAYS.map(([h, i, t, s], n) => `<button class="ws-row ws-way${n ? '' : ' main'}" type="button" data-way="${h}"><span class="ws-pic ws-ic">${icon(i)}</span><span class="ws-t"><b>${t}</b><span>${s}</span></span><span class="ws-go" aria-hidden="true">${icon('down')}</span></button>`).join('')}</div></div>`;
}

let target = null; // { id, then } for the password view
function passView() {
  const w = state.wallets.list.find(x => x.id === target?.id); if (!w) return listView();
  return `
    <div class="ws-h"><button class="ws-x ws-back" type="button" data-view="list" aria-label="Back to wallets">${icon('back')}</button><h2 id="ws-title">Open ${esc(w.name)}</h2><button class="ws-x" type="button" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="ws-b"><div class="ws-card ws-plain"><span class="ws-pic">${sigil(w.address, 44)}</span><div class="ws-t"><b>${esc(w.name)}</b><span class="mono">${esc(cut(w.address, 6, 4))}</span></div></div>
      <form id="ws-pw" class="ws-form"><label>Password<input type="password" name="p" autocomplete="current-password" required enterkeyhint="go"></label><p class="say" role="status"></p>
        <div class="row gap"><button class="btn main">${target.then === 'remove' ? 'Open, then remove' : 'Open wallet'}</button><button class="btn" type="button" data-view="list">Cancel</button></div></form>
      <p class="ws-lead fine">${isWatch() ? 'The watched address closes first: one wallet is open at a time.' : isUnlocked() ? `${esc(thisWallet()?.name ?? 'The open wallet')} logs out first: only one wallet’s keys are ever in memory.` : ''}${target.then === 'remove' ? ' Forgot the password? On the unlock screen, “Restore from your 24 words” sets a new one first.' : ''}</p></div>`;
}

// the first useful control of a view: the password field, the account in use, or the first way to add a wallet
const focusFirst = () => (d.querySelector('#ws-pw input') ?? d.querySelector(view === 'list' ? '.ws-row.on, .ws-row, .ws-add' : '.ws-row, .ws-back'))?.focus({ preventScroll: true });
function draw(v = view, dir = 0) {
  view = v;
  d.innerHTML = `<div class="ws-v${dir > 0 ? ' fwd' : dir < 0 ? ' bwd' : ''}">${v === 'add' ? addView() : v === 'pass' ? passView() : listView()}</div>`;
  eyes(d);
  if (v === 'list') balances();
  focusFirst();
  const f = d.querySelector('#ws-pw');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const say = f.querySelector('.say'), b = f.querySelector('.btn.main'), was = b.innerHTML;
    b.disabled = true; b.innerHTML = '<span class="spin"></span> Opening…'; say.textContent = ''; say.className = 'say';
    try {
      const then = target.then;
      await accountActs.openWallet(target.id, f.p.value);
      close(() => { if (then === 'remove') accountActs.removeWallet(state.wallets.current); });
    } catch (err) { say.textContent = err.message; say.className = 'say bad'; b.disabled = false; b.innerHTML = was; f.p.select(); }
  };
}

// Balances come from the node every time the list is drawn, and again every few seconds while it stays open, so a
// payment that lands shows up without closing the sheet. Coins on their way in (not in a block yet) are named too.
// A wallet the node can't read keeps its last known number, or shows nothing.
let ticking = 0;
async function balances() {
  const sheet = d, rows = [...sheet.querySelectorAll('[data-bal]')], mine = allMine();
  const all = [...new Set([...rows.map(el => el.dataset.bal), ...mine])].filter(Boolean);
  const waiting = node.waiting ? node.waiting().catch(() => []) : Promise.resolve([]);
  const paint = () => {
    if (d !== sheet || view !== 'list') return;
    for (const el of rows) if (el.isConnected && known.has(el.dataset.bal)) el.innerHTML = balText(el.dataset.bal);
    const t = sheet.querySelector('[data-total]'); if (t && mine.every(a => known.has(a))) t.innerHTML = totalText(mine);
  };
  await Promise.all(all.map(async addr => {
    try {
      const [a, w] = await Promise.all([node.account(addr), waiting]);
      const coming = (Array.isArray(w) ? w : []).filter(x => x?.to === addr && x.from !== addr && x.kind !== 'keyChange').reduce((n, x) => n + BigInt(x.amount ?? 0), 0n);
      known.set(addr, { balance: BigInt(a?.balance ?? 0), coming });
    } catch { for (const el of rows) if (el.isConnected && el.dataset.bal === addr && !known.has(addr)) el.textContent = ''; }
    paint();
  }));
}
function keepFresh() {
  clearInterval(ticking);
  ticking = setInterval(() => { if (!d?.open) clearInterval(ticking); else if (view === 'list' && !document.hidden && !d.querySelector('.ws-pop')) balances(); }, 8000);
}

// The "…" menu of a wallet. It floats in the top layer, above the sheet's scrolling list and its bottom bar, so it is
// never cut: under its button when there is room, above it when there isn't, and always inside the window.
function shut() {
  const m = d?.querySelector('.ws-pop'); if (!m) return;
  m.remove(); removeEventListener('resize', shut); d.removeEventListener('scroll', shut, true);
  for (const b of d.querySelectorAll('.ws-more[aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false');
}
function place(m, btn, quiet = false) {
  const b = btn.getBoundingClientRect(), W = innerWidth, H = innerHeight, gap = 6, pad = 8;
  m.style.animation = 'none'; m.style.left = '0px'; m.style.top = '0px';
  const at = m.getBoundingClientRect(); // where "0, 0" really lands, whatever the menu is measured against
  const x = Math.max(pad, Math.min(b.right - at.width, W - at.width - pad));
  const below = b.bottom + gap, above = b.top - gap - at.height;
  const y = below + at.height <= H - pad ? below : above >= pad ? above : Math.max(pad, H - at.height - pad);
  m.style.left = `${x - at.left}px`; m.style.top = `${y - at.top}px`;
  m.classList.toggle('up', y < b.top); m.style.animation = quiet ? 'none' : ''; m.at = `${Math.round(b.left)},${Math.round(b.top)}`;
}
function pop(btn) {
  shut();
  const id = btn.dataset.more, w = state.wallets.list.find(x => x.id === id), on = id === state.wallets.current;
  const acct = btn.dataset.amore !== undefined ? Number(btn.dataset.amore) : -1;
  const m = document.createElement('div'); m.className = 'ws-pop'; m.setAttribute('role', 'menu');
  // An account's menu: Rename, and Hide (accounts come from the 24 words, so one can be hidden but never deleted;
  // Account I is the wallet's own address and stays).
  if (acct >= 0) m.innerHTML = `<button type="button" role="menuitem" data-aren="${acct}">${icon('edit')} Rename</button>${acct > 0 ? `<button type="button" role="menuitem" data-ahide="${acct}">${icon('eye')} Hide account…</button>` : ''}`;
  else m.innerHTML = `${host.multi ? `<button type="button" role="menuitem" data-wren="${esc(id)}">${icon('edit')} Rename</button>` : ''}<button type="button" role="menuitem" data-save="${esc(id)}">${icon('save')} Save a copy</button><button type="button" role="menuitem" class="ws-danger" data-remove="${esc(id)}">${icon('x')} ${w?.kind === 'watch' ? 'Stop watching' : 'Remove…'}</button>`;
  if (acct < 0 && on && !host.multi) m.querySelector('[data-remove]')?.remove();
  d.append(m); // inside the dialog, so it can be used while the sheet is open
  try { m.popover = 'manual'; m.showPopover(); } catch { /* an older browser: it stays a fixed box in the sheet */ }
  place(m, btn); btn.setAttribute('aria-expanded', 'true');
  // opened while the sheet was still sliding in: put it right again once things stand still
  const again = () => { const b = btn.getBoundingClientRect(); if (m.isConnected && m.at !== `${Math.round(b.left)},${Math.round(b.top)}`) place(m, btn, true); };
  setTimeout(again, 220); setTimeout(again, 520);
  m.querySelector('button')?.focus({ preventScroll: true });
  m.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); shut(); btn.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const all = [...m.querySelectorAll('button')], k = all.indexOf(document.activeElement); all[(k + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus(); }
  });
  addEventListener('resize', shut); d.addEventListener('scroll', shut, true);
}

async function onClick(e) {
  if (!e.target.closest('.ws-pop, .ws-more')) shut(); // a click anywhere else closes the menu
  const t = e.target.closest('button'); if (!t) { if (e.target === d) close(); return; }
  const ds = t.dataset;
  if (ds.close !== undefined) close();
  else if (ds.view) { if (ds.view === 'list' && !isUnlocked() && !isWatch()) close(); else draw(ds.view, ds.view === 'list' ? -1 : 1); } // locked: the list, with its names and balances, stays closed
  else if (ds.more || ds.amore !== undefined) { if (t.getAttribute('aria-expanded') === 'true') shut(); else pop(t); }
  else if (ds.aren !== undefined) { const i = Number(ds.aren); close(() => accountActs.rename(i)); }
  else if (ds.ahide !== undefined) { const i = Number(ds.ahide); close(() => accountActs.hide(i)); }
  else if (ds.ashow !== undefined) {
    t.disabled = true;
    try { await accountActs.show(Number(ds.ashow)); } catch (err) { toast(err.message, 'bad'); }
    if (d?.open && view === 'list') draw('list');
  }
  else if (ds.find !== undefined) {
    const sub = t.querySelector('.ws-t span'), say = d.querySelector('#ws-find');
    t.disabled = true; t.classList.add('busy'); if (say) { say.textContent = ''; say.className = 'say ws-say'; }
    try {
      const found = await accountActs.find(text => { if (sub?.isConnected) sub.textContent = text; });
      findSaid = found.length ? { good: true, text: `Found ${found.join(', ')}. ${found.length > 1 ? 'They’re' : 'It’s'} on the list now.${found.missed}` } : { text: found.none + found.missed };
    } catch (err) { findSaid = { bad: true, text: err.message }; }
    if (d?.open && view === 'list') draw('list');
  }
  else if (ds.i !== undefined) { const i = Number(ds.i); close(() => { if (i !== state.active) accountActs.use(i).catch(err => toast(err.message, 'bad')); }); }
  else if (ds.addacct !== undefined) close(() => accountActs.add());
  else if (ds.w) {
    const w = state.wallets.list.find(x => x.id === ds.w); if (!w) return;
    if (w.kind === 'watch') { try { await accountActs.openWallet(w.id); close(); } catch (err) { toast(err.message, 'bad'); } }
    else { target = { id: w.id }; draw('pass', 1); }
  }
  else if (ds.wren) { const id = ds.wren; close(() => accountActs.renameWallet(id)); }
  else if (ds.save) {
    const id = ds.save, v = await idbGet(`vault:${id}`).catch(() => null) ?? (id === state.wallets.current ? state.vault : null); // as it is kept now: another tab may have changed its password
    if (!v) { toast('That wallet file couldn’t be read.', 'bad'); return; }
    download(`nostra-wallet-${String(v.address).slice(-6)}.json`, JSON.stringify(v, null, 2)); toast(state.wallets.list.find(x => x.id === id)?.kind === 'watch' ? 'Saved. It holds the address only, no keys.' : 'Wallet file saved. It opens with its password.', 'good');
    shut();
  }
  else if (ds.remove) {
    const id = ds.remove, w = state.wallets.list.find(x => x.id === id);
    // Removing a wallet with keys goes through the checked flow, which needs that wallet open: ask its password first.
    if (w && w.kind !== 'watch' && id !== state.wallets.current) { target = { id, then: 'remove' }; draw('pass', 1); }
    else close(() => accountActs.removeWallet(id));
  }
  else if (ds.way) { const way = ds.way; close(() => { state.adding = true; state.replacing = false; state.addFrom = state.lastScreen || '#/overview'; go(`#/${way}`); }); }
  else if (ds.settings !== undefined) close(() => go('#/settings'));
  else if (ds.logout !== undefined) close(() => accountActs.logout());
}

// Opens the sheet. 'add' starts at the ways to add a wallet.
export function openSheet(start = 'list') {
  if (d?.open) { draw(start); return; }
  // another tab may have added, renamed or removed a wallet
  host.wallets().then(w => { const was = JSON.stringify(state.wallets.list); state.wallets = w; if (JSON.stringify(w.list) !== was && d?.open && view === 'list') draw(); }, () => {});
  d = document.createElement('dialog'); d.className = 'wsheet'; d.setAttribute('aria-labelledby', 'ws-title');
  document.body.append(d);
  d.addEventListener('click', onClick);
  d.addEventListener('close', () => {
    $('#acct')?.setAttribute('aria-expanded', 'false'); $('#hchip')?.setAttribute('aria-expanded', 'false');
    const t = after; after = null; d.remove(); d = null; findSaid = {};
    // The sheet took one step in the history, so Back can close it; closing it any other way gives that step back.
    if (pushed) { pushed = false; if (t) addEventListener('popstate', () => setTimeout(t), { once: true }); history.back(); } else t?.();
  });
  draw(start); keepFresh();
  d.showModal(); focusFirst(); // showModal puts focus on the first button (Close); start on the useful one instead
  $('#acct')?.setAttribute('aria-expanded', 'true'); $('#hchip')?.setAttribute('aria-expanded', 'true');
  history.pushState({ wsheet: 1 }, ''); pushed = true;
}
export function close(then = null) { after = then; if (d?.open) d.close(); else { after = null; then?.(); } }
export const sheetOpen = () => Boolean(d?.open);
export function askPassword(id, then = null) { openSheet('list'); target = { id, then }; draw('pass', 1); }
// Browser Back while the sheet is open closes it (rule 6).
addEventListener('popstate', () => { if (d?.open && pushed) { pushed = false; d.close(); } });
