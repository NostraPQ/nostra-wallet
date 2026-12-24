// Opens the wallet, draws the app shell (side bar and top bar), picks the screen, and keeps the numbers fresh.
import { cut } from '../../core/money.js';
import { $, $$, esc, eyes, icon, modal, nf, speed, toast, dropdowns } from './dom.js';
import { ask, isUnlocked, lock, setAutoLock, setUnlocked, whenLocked } from './keys.js';
import { idbGet } from './idb.js';
import { DESKTOP, everyNode, host, useAdapter } from './host.js';
import { accountActs, accountName, forgetFaucet, go, here, isWatch, loadAccount, loadData, me, netChip, netName, netSwitch, netTag, network, node, onNetSwitch, onTest, reopen, saveAccounts, shownAccounts, state, syncFiles, thisWallet, tryAgain } from './state.js';
import { fileNetwork, fileProblem, networkNamed, webChoices } from '../../core/networks.js';
import { MAX_ACCOUNTS, NAME_MAX, defaultName, nextIndex, cleanName, nameTaken, sameName } from '../../core/accounts.js';
import { heightProblem } from '../../core/trust.js';
import { readLink } from '../../core/money.js';
import { applyTheme, effectiveTheme, setTheme } from './theme.js';
import { animate, grain, lockup, stagePlain } from './scene.js';
import { askPassword, close as closeSheet, openSheet, sheetOpen } from './wallets.js';
import { sigil } from './sigil.js';
import { create, importOld, restore, unlock, watch, welcome } from './screens/start.js';

applyTheme();
grain();

const NAV = [
['overview', 'Overview', 'home'], ['send', 'Send', 'send'], ['receive', 'Receive', 'recv'], ['history', 'History', 'hist'],
  ['grp', 'Protection'], ['security', 'Security', 'shield'],
]; // Settings opens from the Wallets sheet's footer; the rail keeps what people do with money
const KEYS = NAV.filter(n => n[0] !== 'grp').map(n => n[0]);
// The screens after unlocking load the first time they're opened, so the first screen needs only start.js.
// A page left open across an update holds old file hashes, so a screen it hasn't loaded yet is refused.
// Reload once to pick up the new page. The session keeps which build already reloaded (app.js's own hash), so a
// broken file can't loop, and a later update still gets its one reload.
const BUILD = document.querySelector('script[type="module"][src$="app.js"]')?.integrity || 'dev';
const stale = e => { if (navigator.onLine !== false && sessionStorage.getItem('nostra-wallet-reloaded') !== BUILD) { sessionStorage.setItem('nostra-wallet-reloaded', BUILD); location.reload(); } throw e; };
const later = (file, name) => (...args) => ({ later: import(file).then(m => { sessionStorage.removeItem('nostra-wallet-reloaded'); return m[name](...args); }, stale) });
const overview = later('./screens/overview.js', 'overview'), send = later('./screens/wallet.js', 'send'), receive = later('./screens/wallet.js', 'receive'),
  history = later('./screens/wallet.js', 'history'), payment = later('./screens/wallet.js', 'payment'), security = later('./screens/security.js', 'security'), settings = later('./screens/settings.js', 'settings');
const OPEN = { __proto__: null, overview, send, receive, history, security, settings };
const ALIAS = { __proto__: null, home: 'overview', portfolio: 'history/charts' };
const BEFORE = { __proto__: null, welcome, create, restore, import: importOld, watch };
// Watch-only: an address and no keys. These screens work; Send and the key parts of Security explain why not.
const WATCH_OK = ['overview', 'receive', 'history', 'settings', 'send', 'security'];

// Wires one part of the shell, if this page has it.
const wire = (sel, f) => { const el = $(sel); if (el) f(el); };
wire('#nav', el => { el.innerHTML = NAV.map(([k, t, i]) => (k === 'grp' ? `<div class="grp">${t}</div>` : `<a href="#/${k}" data-k="${k}" title="${t} (${KEYS.indexOf(k) + 1})" aria-label="${t}">${icon(i)}<span>${t}</span><kbd aria-hidden="true">${KEYS.indexOf(k) + 1}</kbd></a>`)).join('')
; });

wire('#lockup', el => { el.outerHTML = lockup(); });
// Phones: five screens in a bar at the bottom; the Menu button opens the rest.
const TABS = [['overview', 'Overview', 'home'], ['send', 'Send', 'send'], ['receive', 'Receive', 'recv'], ['history', 'History', 'hist'], ['security', 'Security', 'shield']];
// The footer every Nostra app shares (kit: footer nav[aria-label="Footer"]), at the end of each screen's scroll.
const NMARK = '<svg class="ic" viewBox="0 0 700 700" aria-hidden="true"><path fill="currentColor" d="M0 0H300V300H500V600H600V0H700V700H400V400H200V100H100V700H0Z"/></svg>';
const GH = '<svg class="ic" viewBox="0 0 12 5" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M2 0h2v1h-2zM8 0h2v1h-2zM1 1h2v1h-2zM9 1h2v1h-2zM0 2h2v1h-2zM10 2h2v1h-2zM1 3h2v1h-2zM9 3h2v1h-2zM2 4h2v1h-2zM8 4h2v1h-2z"/></svg>';
const ic = k => icon(k).replace('<svg ', '<svg class="ic" ');
// The footer is one quiet line: every way out is in the rail (nostra.sh, Docs, GitHub, X) and the header (Explorer).
const foot = () => {
  const n = here(), coin = '<svg class="nm" viewBox="0 0 700 700" role="img" aria-label="N"><path fill="currentColor" d="M0 0H300V300H500V600H600V0H700V700H400V400H200V100H100V700H0Z"/></svg>';
  // The line says what the coins here are: real on mainnet, without value everywhere else. The faucet link shows only where there is one.
  const say = onTest() ? `${esc(n.label)} ${coin} has no value.` : `Mainnet ${coin} is real. A payment can’t be undone.`;
  return `<footer class="appfoot slim" data-net="${n.id}"><div class="fb"><span class="fl">${NMARK}<b>Nostra</b> <i>wallet</i></span><p class="end${onTest() ? '' : ' real'}">${say}</p></div><nav aria-label="Footer">${[
    ...(n.faucet ? [['https://faucet.nostra.sh/', ic('in'), 'Faucet']] : []), ['https://nostra.sh/miner.html', ic('pick'), 'Miner'], ['https://nostra.sh/coin.html', ic('chart'), '$NOSTRA'],
  ].map(([h, i, t]) => `<a href="${h}" rel="noopener">${i}<span>${t}</span></a>`).join('')}</nav></footer>`;
};
// The explorer's links follow the network: its own explorer, or no link where it has none.
const exTitle = () => `Every block and payment on the ${here().label.toLowerCase()}`;
function explorerLinks() {
  const at = here().explorer;
  // The label follows the network even where the link is hidden, so it is never another network's.
  $$('#explore, #sitelinks a.xpl').forEach(a => { a.style.display = at ? '' : 'none'; a.title = exTitle(); if (at) a.href = `${at}/`; });
}
// The ways out to the rest of Nostra sit at the foot of the rail, just above the account box.
wire('.rail-foot', el => { if ($('#sitelinks')) return;
  const SITES = [[`${here().explorer || 'https://explorer.nostra.sh'}/`, 'Explorer', exTitle(), ic('search'), 'phone xpl'], ['https://nostra.sh', 'nostra.sh', 'The Nostra website', NMARK], ['https://docs.nostra.sh', 'Docs', 'Guides and how it works', ic('doc')], ['https://github.com/NostraPQ', 'GitHub', 'The open-source code', GH], ['https://x.com/NostraPQ', '@NostraPQ', 'Nostra on X', ic('x')]];
  el.insertAdjacentHTML('beforebegin', `<nav id="sitelinks" class="sitelinks" aria-label="Nostra"><div class="grp">Nostra</div>${SITES.map(([h, t, d, i, c]) => `<a class="ext${c ? ` ${c}` : ''}" href="${h}" rel="noopener" title="${d}" aria-label="${t}">${i}<span>${t}</span></a>`).join('')}</nav>`); });

// The side bar folds to a thin strip (desktop and tablet widths): the N, the screens as icons, the account as its
// portrait. The choice is kept on this device; boot-theme.js puts html.slim on before the first frame.
const RAIL_KEY = 'nostra-wallet-rail';
// the node connection, shown as a dot on the wallet picture in the rail (see netState)
const NET = { kind: 'soon', say: 'Looking for the node' };
const netDot = () => `<i class="sgdot ${NET.kind}" title="${esc(NET.say)}"></i>`;
const isSlim = () => document.documentElement.classList.contains('slim') && matchMedia('(min-width: 861px)').matches;
const FOLD = '<svg viewBox="0 0 6 5" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M2 0h1v1h-1zM5 0h1v1h-1zM1 1h1v1h-1zM4 1h1v1h-1zM0 2h1v1h-1zM3 2h1v1h-1zM1 3h1v1h-1zM4 3h1v1h-1zM2 4h1v1h-1zM5 4h1v1h-1z"/></svg>';
function foldLabel() {
  const slim = document.documentElement.classList.contains('slim');
  wire('#railtog', b => { const t = slim ? 'Expand the side bar' : 'Collapse the side bar'; b.setAttribute('aria-label', t); b.title = `${t} ([)`; b.setAttribute('aria-expanded', String(!slim)); });
}
// The fold's motion: one spring (320 ms, cubic-bezier(.2,.9,.25,1) in style.css) for the button, the [ key and a drag
// let go. html.railanim is on only while it runs; at its end 'railsettle' tells the balance card to draw once more.
const SPRING_MS = 320, OPEN_W = 244, SLIM_W = 72;
function settle() {
  const root = document.documentElement;
  root.classList.add('railanim'); clearTimeout(fold.t);
  fold.t = setTimeout(() => { root.classList.remove('railanim'); dispatchEvent(new Event('railsettle')); }, SPRING_MS + 60);
}
function fold(slim = !document.documentElement.classList.contains('slim')) {
  settle();
  document.documentElement.classList.toggle('slim', slim);
  try { slim ? localStorage.setItem(RAIL_KEY, 'slim') : localStorage.removeItem(RAIL_KEY); } catch { /* private mode */ }
  closeAcctMenu(); hideRailTip(); foldLabel();
}
// The rail's whole right edge is a handle: the rail follows the pointer 1:1 (a CSS variable, no
// transition), the labels fade and slide with it, and on release it springs to folded or open: a quick flick decides
// by its direction, a slow drag by which side of halfway it ends. Mouse, pen and touch (tablets); phones have the tab bar.
function railGrip(g) {
  if (g.dataset.on) return; g.dataset.on = '1';
  const root = document.documentElement, app = g.closest('.app') ?? $('.app');
  let s = null;
  g.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !matchMedia('(min-width: 861px)').matches) return;
    e.preventDefault(); g.setPointerCapture(e.pointerId);
    s = { x: e.clientX, w0: root.classList.contains('slim') ? SLIM_W : OPEN_W, w: 0, moved: false, pts: [[e.clientX, e.timeStamp]] };
  });
  g.addEventListener('pointermove', e => {
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved) {
      if (Math.abs(dx) < 3) return;
      s.moved = true; clearTimeout(fold.t); root.classList.remove('railanim', 'slim'); root.classList.add('raildrag'); closeAcctMenu(); hideRailTip();
    }
    let w = s.w0 + dx; // past either end it gives a little, like a rubber band
    if (w < SLIM_W) w = SLIM_W - Math.min(14, (SLIM_W - w) * 0.25); else if (w > OPEN_W) w = OPEN_W + Math.min(14, (w - OPEN_W) * 0.25);
    s.w = w;
    app.style.setProperty('--rw', `${w.toFixed(1)}px`);
    root.style.setProperty('--railp', Math.max(0, Math.min(1, (w - SLIM_W) / (OPEN_W - SLIM_W))).toFixed(3));
    s.pts.push([e.clientX, e.timeStamp]); if (s.pts.length > 5) s.pts.shift();
  });
  const end = e => {
    if (!s) return; const d = s; s = null;
    if (!d.moved) return;
    const [x0, t0] = d.pts[0], v = (e.clientX - x0) / Math.max(1, e.timeStamp - t0); // px per ms over the last moves
    const slim = Math.abs(v) > 0.4 ? v < 0 : d.w < (SLIM_W + OPEN_W) / 2;
    root.classList.remove('raildrag');
    settle(); // on before the width lets go, so the spring starts from where the pointer left it
    app.style.removeProperty('--rw'); root.style.removeProperty('--railp');
    root.classList.toggle('slim', slim);
    try { slim ? localStorage.setItem(RAIL_KEY, 'slim') : localStorage.removeItem(RAIL_KEY); } catch { /* private mode */ }
    foldLabel();
  };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('lostpointercapture', e => { if (s) end(e); });
}
wire('.rail', el => {
  if (!$('#railtog')) el.insertAdjacentHTML('afterend', `<button class="railtog" id="railtog" type="button" aria-controls="nav">${FOLD}</button>`);
  $('#railtog').onclick = () => fold();
  if (!$('#railgrip')) el.insertAdjacentHTML('afterend', '<div class="railgrip" id="railgrip" aria-hidden="true"></div>');
  railGrip($('#railgrip'));
  foldLabel();
  // Folded, each icon says its name beside it (the browser's own slow tooltip is held back meanwhile).
  const show = e => {
    const it = e.target.closest?.('#nav a, #sitelinks a, #acct, .lockup, #hstat'); if (!it || !isSlim() || it.contains(e.relatedTarget)) return;
    const t = it.dataset.tip ?? it.getAttribute('title') ?? '', lab = it.querySelector(':scope>span:not(.sgav):not(.sr)')?.textContent.trim();
    if (it.hasAttribute('title')) { it.dataset.title = it.title; it.removeAttribute('title'); }
    const text = it.dataset.tip ? t : lab && !(it.dataset.title ?? '').startsWith(lab) ? `${lab}\n${it.dataset.title ?? ''}`.trim() : it.dataset.title || lab || '';
    const tip = $('#tip'); if (!tip || !text) return;
    // The name sits beside its own icon, just outside the folded bar: never over the logo or the Testnet tag. An
    // item with no place on screen, or a bar that is open (it shows the names itself), gets no tip.
    const r = it.getBoundingClientRect(), bar = el.getBoundingClientRect();
    if (!r.width || !r.height || bar.width > 140) return;
    tip.textContent = text; tip.classList.add('railtip');
    tip.style.left = `${Math.min(Math.max(bar.right, r.right) + 10, innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, r.top + r.height / 2 - tip.offsetHeight / 2))}px`; tip.style.opacity = 1;
    railTipOn = it;
  };
  const hide = e => { if (railTipOn && (!e.relatedTarget || !railTipOn.contains(e.relatedTarget))) hideRailTip(); };
  el.addEventListener('pointerover', show); el.addEventListener('focusin', show);
  el.addEventListener('pointerout', hide); el.addEventListener('focusout', hide);
  // A tip never outlives what it names: any click, key, scroll, new screen or change of size takes it away.
  for (const what of ['pointerdown', 'keydown', 'wheel', 'hashchange', 'resize', 'blur']) addEventListener(what, () => { if (railTipOn) hideRailTip(); }, { capture: true, passive: true });
});
let railTipOn = null;
function hideRailTip() {
  if (railTipOn?.dataset.title !== undefined) { railTipOn.setAttribute('title', railTipOn.dataset.title); delete railTipOn.dataset.title; }
  railTipOn = null;
  const tip = $('#tip'); if (tip?.classList.contains('railtip')) { tip.style.opacity = 0; tip.classList.remove('railtip'); }
}
function closeAcctMenu() { if (sheetOpen()) closeSheet(); }
// Explorer: a button in the header, next to the night switch.
wire('#theme', el => { if (!$('#explore')) el.insertAdjacentHTML('beforebegin', `<a class="btn sm explore" id="explore" href="${here().explorer || 'https://explorer.nostra.sh'}/" rel="noopener" title="${exTitle()}">${icon('search')}<span>Explorer</span></a>`); });
wire('#tabbar', el => { el.innerHTML = TABS.map(([k, t, i]) => `<a href="#/${k}" data-k="${k}">${icon(i)}<span>${t}</span></a>`).join(''); });
wire('#menubtn', el => { el.onclick = () => { const open = document.body.classList.toggle('navopen'); el.setAttribute('aria-expanded', String(open)); el.textContent = open ? 'Close' : 'Menu'; }; });
const closeNav = () => { document.body.classList.remove('navopen'); wire('#menubtn', el => { el.setAttribute('aria-expanded', 'false'); el.textContent = 'Menu'; }); };
wire('#mode', el => { el.hidden = true; });
// Log out: one name everywhere (header, Wallets sheet, the L key). It locks the wallet and shows Unlock.
wire('#lock', el => { el.className = 'ib logout'; el.innerHTML = icon('lock'); el.title = 'Log out (L)'; el.setAttribute('aria-label', 'Log out'); el.onclick = () => lock(); });
// Phones: the wallet chip sits in the header row, beside the theme switch.
wire('#menubtn', el => { if (!$('#hchip')) el.insertAdjacentHTML('beforebegin', '<button class="hchip" id="hchip" type="button" aria-haspopup="dialog" aria-expanded="false" hidden></button>'); $('#hchip').onclick = () => openSheet(); });
// Phones: the theme switch sits in the top row beside Menu, the same plaque size (the header row under it is gone).
wire('#menubtn', el => { if (!$('#railtheme')) el.insertAdjacentHTML('beforebegin', '<button class="ib railtheme" id="railtheme" type="button" aria-label="Switch light or dark theme" title="Theme"></button>'); });
const THEMES = ['#theme', '#railtheme'];
const themeIcon = () => THEMES.forEach(s => wire(s, el => { el.innerHTML = icon(effectiveTheme() === 'dark' ? 'sun' : 'moon'); }));
THEMES.forEach(s => wire(s, el => { el.onclick = () => setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); }));
addEventListener('theme', () => { themeIcon(); current?.live?.().catch(() => {}); current?.onTheme?.(); });
themeIcon();

let current = null, ends = [], drawn = 0;
// A wallet is open (unlocked, or a watched address). Then start screens are plain pages.
const inside = () => Boolean(state.vault) && (isUnlocked() || isWatch());

// Cancel in an add-a-wallet page inside the app: back to the screen they were on, as if the flow was never opened.
document.addEventListener('click', e => {
  const a = e.target.closest?.('a.addcancel'); if (!a || !inside()) return;
  e.preventDefault(); state.adding = false;
  if (window.history.state?.addflow) window.history.back(); else location.replace(state.addFrom || '#/overview');
});
// A payment id in an address: 64 hex digits, with or without 0x.
const txId = arg => (/^(?:0x)?[0-9a-f]{64}$/i.test(arg ?? '') ? arg.toLowerCase().replace(/^0x/, '') : null);
const isTx = h => (h ?? '').startsWith('#/tx/');
// Each history step remembers where its screen was scrolled, so stepping back (from a payment to its list, say)
// lands where it was left. On phones the page itself scrolls; on wider screens the view does. Both are kept.
try { window.history.scrollRestoration = 'manual'; } catch { /* an old browser keeps its own way */ }
const places = new Map(); // history step → { v, d }
let steps = 0;
const stepKey = () => window.history.state?.step;
addEventListener('scroll', () => { const k = stepKey(), v = $('#view'); if (k && v) places.set(k, { v: v.scrollTop, d: document.scrollingElement?.scrollTop ?? 0 }); }, { passive: true, capture: true });
function putBack(view, place, mine) {
  const d = document.scrollingElement; let n = 0;
  const step = () => {
    if (mine !== drawn || !view.isConnected) return;
    // the list may still be loading: wait (a second and a half at most) until the page is tall enough
    const fits = view.scrollHeight - view.clientHeight >= place.v - 1 && d.scrollHeight - d.clientHeight >= place.d - 1;
    if (fits || ++n > 90) { view.scrollTop = place.v; d.scrollTop = place.d; return; }
    setTimeout(step, 16);
  };
  step();
}
// A link cut short can end in half a % code: it reads as nothing, and the screen still opens.
const decoded = v => { try { return decodeURIComponent(v ?? ''); } catch { return ''; } };
function pick() {
  const [, raw = '', ...rest] = location.hash.split('/');
  const arg = rest.join('/') || undefined;
  if (ALIAS[raw]) { location.replace(`#/${ALIAS[raw]}`); return null; }
  // A payment request link (#/pay/nostra:0x…?amount=…): kept, then Send fills itself in.
  if (raw === 'pay') { const link = (/^(web\+)?nostra:|^0x/i.test(arg ?? '') && readLink(arg)) || readLink(decoded(arg)); if (link) state.payLink = link; else { state.payLink = state.payWait = null; setTimeout(() => { $('#f [name=to]')?.form.reset(); toast('That payment link can’t be read, so nothing was filled in.', 'bad'); }, 600); } location.replace('#/send'); return null; }
  const name = raw.split('?')[0];
  // Inside the app start screens are plain pages: no stage, logo or picture.
  stagePlain(inside());
  // Adding a wallet: in the app it starts in the Wallets sheet; from Unlock it is the start stage, with a way back.
  if (raw === 'add') {
    if (!host.multi) { location.replace('#/settings/wallets'); return null; }
    if (inside()) { location.replace(state.lastScreen || '#/overview'); openSheet('add'); return null; }
    state.adding = true; location.replace('#/welcome'); return null;
  }
  if (raw === 'back') { state.adding = false; location.replace('#/overview'); return null; }
  // In the app, a start address is a step of adding a wallet (picked in the sheet); otherwise it came from Back or was
  // typed, and goes to Overview. Its Cancel (#/welcome) returns to the screen they were on. Its steps keep the open
  // wallet open: making, restoring or opening the new one replaces the keys in memory, and watching logs out first.
  if (inside() && BEFORE[name] && !(isWatch() && name === 'restore')) {
    if (!state.adding) { location.replace('#/overview'); return null; }
    if (name === 'welcome') { state.adding = false; location.replace(state.addFrom || '#/overview'); return null; }
    // marks this history step as the flow's, so Cancel can step back to the screen they came from (no extra step)
    if (!window.history.state?.addflow) window.history.replaceState({ ...window.history.state, addflow: 1 }, ''); // (history is the History screen here)
    return BEFORE[name]();
  }
  if (state.adding && state.vault && BEFORE[name]) return BEFORE[name]();
  if (state.adding && state.vault && name !== 'settings') state.adding = false;
  if (!state.vault) return BEFORE[name] ? BEFORE[name]() : (location.replace('#/welcome'), welcome());
  if (isWatch()) {
    if (BEFORE[name] && name !== 'restore') { location.replace('#/overview'); return null; }
    if (name === 'restore') return restore();
    if (name === 'history' && txId(arg)) { location.replace(`#/tx/${txId(arg)}`); return null; } // the payment page's old address
    if (name === 'tx') return payment(txId(arg) ?? '');
    if (!WATCH_OK.includes(name)) { location.replace('#/overview'); return null; }
    return OPEN[name](arg ? decoded(arg) : undefined);
  }
  if (name === 'settings' && !isUnlocked()) return settings();
  if (BEFORE[name] && !(name === 'restore' && state.replacing)) { location.replace('#/overview'); return null; }
  if (name === 'restore' && state.replacing) return restore();
  if (!isUnlocked()) { state.after = location.hash; return unlock(); }
  if (name === 'history' && txId(arg)) { location.replace(`#/tx/${txId(arg)}`); return null; } // the payment page's old address
  if (name === 'tx') return payment(txId(arg) ?? '');
  if (!OPEN[name]) { location.replace('#/overview'); return null; }
  return OPEN[name](arg ? decoded(arg) : undefined);
}

function shell() {
  const a = me();
  const many = isUnlocked() && state.info?.kind === 'phrase';
  // Locked (the Settings screen is the only one open then): no screen links, no account names, no switcher.
  // Only a short public address and a way back to unlock.
  const locked = Boolean(state.vault) && !isWatch() && !isUnlocked();
  document.body.classList.toggle('locked', locked);
  wire('#who', el => {
    if (!a) { el.innerHTML = ''; return; }
    if (locked) { // the account that opens on unlock, as on the unlock screen
      const o = state.accounts.find(x => x.index === state.active)?.address ?? a;
      const wn = thisWallet()?.name ?? 'Locked';
      el.innerHTML = `<a class="acct" id="acct" href="#/unlock" aria-label="${esc(wn)} is locked. Back to unlock" data-tip="${esc(wn)}, locked\n${esc(cut(o, 6, 4))}"><span class="sgav" aria-hidden="true">${sigil(o, 40)}<i class="sglock">${icon('lock')}</i></span><b>${esc(wn)}</b><span class="a">Locked · ${esc(cut(o, 6, 4))}</span></a>`;
      return;
    }
    // The wallet chip: its seal, the wallet's name, the account in use (or the short address), a down arrow.
    // A watch wallet shows its "Watch only" tag on the second line instead: both did not fit, and the tag ran past the
    // chip's edge. Its address stays in the chip's label and tip, and on the banknote.
    // It opens the Wallets sheet (ui/js/wallets.js), the one place for wallets, accounts, Settings and Log out.
    const wn = thisWallet()?.name ?? (isWatch() ? 'Watching' : 'My wallet');
    const sub = !isWatch() && shownAccounts().length > 1 ? `${accountName()} · ${cut(a, 4, 4)}` : cut(a, 6, 4);
    const subHtml = !isWatch() && shownAccounts().length > 1 ? `<span class="an">${esc(accountName())}</span><span class="ad"> · ${esc(cut(a, 4, 4))}</span>` : esc(sub);
    const lab = `Wallets: ${esc(wn)}, ${esc(sub)}${isWatch() ? ', watch only' : ''}`;
    el.innerHTML = `<button class="acct${isWatch() ? ' watch' : ''}" type="button" id="acct" aria-haspopup="dialog" aria-expanded="false" aria-label="${lab}. ${esc(NET.say)}" data-label="${lab}" data-tip="${esc(wn)}\n${esc(sub)}"><span class="sgav" aria-hidden="true">${sigil(a, 40)}${netDot()}</span><b><span class="wn">${esc(wn)}</span></b><span class="chev" aria-hidden="true">${icon('down')}</span><span class="a">${isWatch() ? '<span class="wtag">Watch only</span>' : subHtml}</span></button>`;
    $('#acct').onclick = e => { e.stopPropagation(); openSheet(); };
  });
  wire('#hchip', el => { const open = Boolean(a) && !locked; el.hidden = !open; if (open) { el.innerHTML = `${sigil(a, 28)}<span class="chev" aria-hidden="true">${icon('down')}</span>`; el.setAttribute('aria-label', `Wallets: ${thisWallet()?.name ?? 'this wallet'}`); } });
  // One status line under the account: watch wallets say so here, so the box needs no extra tag.
  // (the line under the box is gone: where the keys live is said in the Wallets sheet's header card)
  wire('#mode', el => { el.hidden = true; el.textContent = ''; });
  const [, name = 'overview'] = location.hash.split('/');
  $$('#nav a, #tabbar a').forEach(el => (el.dataset.k === (name === 'tx' ? 'history' : name.split('?')[0]) ? el.setAttribute('aria-current', 'page') : el.removeAttribute('aria-current')));
  wire('#lock', el => { el.hidden = !isUnlocked(); });
  netTop();
}

// Opening another wallet from the Wallets sheet, without leaving the screen.
// A wallet with keys: its password opens it in the key worker first, which replaces the open wallet's keys only once
// the password is right, so a wrong one changes nothing. A watched address: the open wallet logs out first.
// Either way the screen stays where it is and its numbers swap in place.
async function openWallet(id, password = '') {
  const w = state.wallets.list.find(x => x.id === id); if (!w) throw new Error('That wallet isn’t in this browser any more.');
  if (w.kind === 'watch') { await host.useWallet(id); if (isUnlocked()) quietLock(); } // first the choice: if that fails, nothing has changed
  else {
    const vault = await idbGet(`vault:${id}`); if (!vault) throw new Error('That wallet’s file couldn’t be read.');
    const saved = await idbGet(`data:${id}:accounts`).catch(() => null), seen = await idbGet(`data:${id}:network`).catch(() => '');
    // The choice is kept first: if it can't be saved, nothing has changed and the keys here stay the open wallet's.
    // Only then are the new keys opened; a wrong password puts the choice back. If anything fails after the keys
    // changed, they are locked, so the screen and the keys can never be two different wallets.
    const before = state.wallets.current;
    await host.useWallet(id);
    let info;
    try { info = await ask('open', { vault, password, account: saved?.main === vault.address ? saved.active ?? 0 : 0, seen }); }
    catch (e) { await host.useWallet(before).catch(() => {}); throw e; }
    try { await reopen(); if (state.vault?.address !== info.main) throw new Error('That wallet’s file changed while it was opening. Open it again.'); }
    catch (e) { quietLock(); throw e; }
    state.info = info; state.active = info.account ?? 0; setUnlocked();
    toast(`${w.name} is open.`, 'good'); render(); loadAccount().catch(() => {});
    return;
  }
  await reopen(); state.adding = false;
  toast(`Watching ${w.name}.`, 'good'); render(); loadAccount().catch(() => {});
}
// After an account change: Settings redraws just its Accounts group (so the page doesn't jump to the top);
// every other screen draws again for the account now in use.
const accountsChanged = () => { if (screenOf() === 'settings') { shell(); dispatchEvent(new Event('accounts')); } else render(); };
// A new name changes no numbers: on Send, what is typed stays.
const renamed = () => (screenOf() === 'send' ? shell() : accountsChanged());
const kept = () => (DESKTOP ? 'computer' : 'browser');
const takenSay = t => `${t.hidden ? 'A hidden account' : 'Another account'} is already called “${t.name}”. Pick a different name.`;
async function useAccount(index, say = true) {
  if (index === state.active && state.info?.address) return;
  state.info = await ask('useAccount', { index });
  state.active = index; state.account = null;
  try { await saveAccounts(); } finally { accountsChanged(); } // the keys are this account's now, so the screen says so even if the choice couldn't be kept
  if (say) toast(`Now using ${accountName()}.`, 'good');
}
// A name field in a dialog: Enter saves, the problem shows under the field, and empty goes back to Account N.
function nameDialog({ title, index, value = '', hint, yes }) {
  const d = modal({ title, body: `<form id="accname" novalidate><label>Name<input name="nm" maxlength="${NAME_MAX}" value="${esc(value)}" placeholder="${esc(defaultName(index))}" autocomplete="off" spellcheck="false" aria-describedby="accname-hint"></label><p class="hint" id="accname-hint">${hint}</p><p class="say" role="status"></p></form>`,
    foot: `<button class="btn" type="button" data-no>Cancel</button><button class="btn main" type="submit" form="accname" data-yes>${esc(yes)}</button>` });
  const f = d.el.querySelector('#accname'), say = f.querySelector('.say');
  d.fail = t => { say.textContent = t; say.className = 'say bad'; f.nm.setAttribute('aria-invalid', 'true'); f.nm.disabled = false; f.nm.focus(); };
  f.nm.oninput = () => { say.textContent = ''; say.className = 'say'; f.nm.removeAttribute('aria-invalid'); };
  d.foot.querySelector('[data-no]').onclick = () => d.close();
  d.form = f; d.yes = d.foot.querySelector('[data-yes]');
  f.nm.focus(); f.nm.select();
  return d;
}
// A new account: named right away (empty keeps Account N). Its two keys take a few seconds to make.
function newAccount() {
  if (!isUnlocked()) return;
  const index = nextIndex(state.accounts);
  if (index < 0) { toast(`A wallet holds up to ${MAX_ACCOUNTS} accounts, and this one has them all. Hidden ones count too: show one again under Hidden accounts, in the Wallets list.`, 'bad'); return; }
  const d = nameDialog({ title: 'Add an account', index, yes: 'Add account',
    hint: `Leave it empty to call it ${esc(defaultName(index))}. It gets its own address and its own two keys, made from your 24 words, so the same words bring it back on any device.` });
  d.form.onsubmit = async e => {
    e.preventDefault(); if (d.busy) return;
    const name = cleanName(d.form.nm.value, index), taken = nameTaken(state.accounts, name, index);
    if (taken) return d.fail(takenSay(taken));
    const no = d.foot.querySelector('[data-no]');
    d.busy = true; d.form.nm.disabled = true; no.disabled = true; d.yes.disabled = true; d.yes.innerHTML = '<span class="spin"></span> Making its two keys…';
    try {
      const r = await ask('addAccount', { index });
      state.accounts = [...state.accounts, { index, name, address: r.address }].sort((x, y) => x.index - y.index);
      await saveAccounts();
      d.busy = false; d.close();
      await useAccount(index, false);
      toast(`${name} is ready and in use.`, 'good');
    } catch (err) {
      if (state.active !== index) state.accounts = state.accounts.filter(a => a.index !== index); // not kept: tried again from the start
      d.busy = false; no.disabled = false; d.yes.disabled = false; d.yes.textContent = 'Try again'; d.fail(err.message); }
  };
}
// Saves a new name. Returns what went wrong, or '' when it's saved.
async function setName(index, raw) {
  const a = state.accounts.find(x => x.index === index); if (!a) return 'That account isn’t in this wallet any more.';
  const name = cleanName(raw, index), taken = nameTaken(state.accounts, name, index);
  if (taken) return takenSay(taken);
  if (name === a.name) return '';
  const was = a.name; a.name = name;
  try { await saveAccounts(); } catch (e) { a.name = was; return `The name wasn’t saved: ${e.message}`; }
  renamed(); toast(`Renamed to ${name}.`, 'good');
  return '';
}
function renameAccount(index = state.active) {
  const a = state.accounts.find(x => x.index === index); if (!a) return;
  const d = nameDialog({ title: 'Rename this account', index, value: a.name, yes: 'Save',
    hint: `Only you see it. It’s kept ${DESKTOP ? 'on this computer' : 'in this browser'}, next to the wallet file. Leave it empty to go back to ${esc(defaultName(index))}.` });
  d.form.onsubmit = async e => { e.preventDefault(); const problem = await setName(index, d.form.nm.value); if (problem) d.fail(problem); else d.close(); };
}
// Hiding only takes an account off the lists. Its keys come from the 24 words and its coins stay at its address,
// so nothing can be lost, and "Hidden accounts" in the Wallets sheet shows it again. Account I is the wallet's own
// address and always stays. Hiding the account in use switches to the next one on the list first.
function hideAccount(index) {
  const a = state.accounts.find(x => x.index === index); if (!a || index === 0) return;
  const inUse = index === state.active, others = shownAccounts().filter(x => x.index !== index);
  const next = others.find(x => x.index > index) ?? others.at(-1) ?? state.accounts[0];
  const d = modal({ title: `Hide ${a.name}?`,
    body: `<p class="sub">It leaves the account lists. Nothing is deleted: its coins stay at its address, and “Hidden accounts” in the Wallets list brings it back any time.</p><p class="hint mt">An account can’t be deleted. It comes from your 24 words, so anyone who has those words can still open it.</p>${inUse ? `<p class="hint mt">It’s the account in use, so the wallet switches to ${esc(next.name)} first.</p>` : ''}`,
    foot: '<p class="say" role="status"></p><button class="btn" type="button" data-no>Keep it</button><button class="btn main" type="button" data-yes>Hide it</button>' });
  d.foot.querySelector('[data-no]').onclick = () => d.close();
  d.foot.querySelector('[data-yes]').onclick = async () => {
    d.busy = true;
    try {
      if (inUse) await useAccount(next.index, false);
      a.hidden = true; await saveAccounts();
      d.busy = false; d.close(); accountsChanged(); toast(`${a.name} is hidden. Its coins are still there.`, 'good');
    } catch (err) { d.busy = false; delete a.hidden; const s = d.foot.querySelector('.say'); s.textContent = err.message; s.className = 'say bad'; }
  };
}
async function showAccount(index) {
  const a = state.accounts.find(x => x.index === index); if (!a) return;
  delete a.hidden;
  try { await saveAccounts(); } catch (e) { a.hidden = true; throw e; }
  accountsChanged(); toast(`${a.name} is back on the lists.`, 'good');
}
// Find used accounts. The words bring back every account, but the wallet can't know how many there were. This makes
// each next account's address (account 2, 3, 4 and so on) and asks the node whether it was ever used, until five in a
// row never were. Every one with a balance or any payment comes back on the list. Restore runs it on its own.
const FIND_GAP = 5;
async function findAccounts(say = () => {}) {
  if (!isUnlocked() || state.info?.kind !== 'phrase') throw new Error('Looking for accounts needs a wallet made from 24 words.');
  // Asked on every network: an account used on the testnet only, or on the mainnet only, is still this wallet's.
  const found = [], whose = state.vault.address, nodes = everyNode(), away = new Set(); let misses = 0;
  for (let index = 1; index < MAX_ACCOUNTS && misses < FIND_GAP; index++) {
    if (state.accounts.some(a => a.index === index)) { misses = 0; continue; }
    say(`Checking ${defaultName(index)}…`);
    const { address } = await ask('addAccount', { index });
    const isUsed = acc => BigInt(acc?.balance ?? 0) > 0n || Number(acc?.count ?? 0) > 0 || (acc?.payments?.length ?? 0) > 0 || Number(acc?.mined?.count ?? 0) > 0 || Number(acc?.nonce ?? 0) > 0;
    const answers = await Promise.all(nodes.map(n => n.node.account(address).then(isUsed, () => { away.add(n.label); return false; })));
    if (away.size === nodes.length) throw new Error('The node didn’t answer, so nothing was checked. Try again in a moment.');
    if (state.vault?.address !== whose) throw new Error('Another wallet was opened, so the search stopped.');
    const used = answers.some(Boolean);
    if (!used) { misses++; continue; }
    misses = 0;
    state.accounts = [...state.accounts, { index, name: defaultName(index), address }].sort((x, y) => x.index - y.index);
    await saveAccounts(); found.push(defaultName(index));
  }
  if (found.length) accountsChanged();
  // What was looked at, in words, for the line under the accounts.
  const asked = nodes.map(n => n.label).filter(l => l && !away.has(l)), missed = [...away].filter(Boolean);
  found.none = `No other used accounts${asked.length ? ` on the ${asked.join(' or the ')}` : ''}.${missed.length ? '' : ' The search stops after five unused accounts in a row.'}`;
  found.missed = missed.length ? ` The ${missed.join(' and the ')} didn’t answer, so it wasn’t checked.` : '';
  return found;
}
// Wallets. Opening another locks the open one first: only one wallet's keys are ever in memory.
async function switchWallet(id) {
  if (id === state.wallets.current) return;
  closeAcctMenu();
  const w = state.wallets.list.find(x => x.id === id); if (!w) throw new Error('That wallet isn’t in this browser any more.');
  await host.useWallet(id);
  await reopen(); state.adding = false;
  lock();
  go('#/overview'); // a wallet with keys shows its own unlock screen; a watched address opens at once
  toast(w.kind === 'watch' ? `Watching ${w.name}.` : `${w.name} is ready to unlock.`, 'good');
}
function renameWallet(id) {
  const w = state.wallets.list.find(x => x.id === id); if (!w) return;
  const d = modal({ title: 'Rename this wallet', body: `<form id="wname" novalidate><label>Name<input name="nm" maxlength="${NAME_MAX}" value="${esc(w.name)}" autocomplete="off" spellcheck="false"></label><p class="hint">Only you see it. It shows in the wallet list and on the unlock screen ${DESKTOP ? 'on this computer' : 'in this browser'}.</p><p class="say" role="status"></p></form>`,
    foot: '<button class="btn" type="button" data-no>Cancel</button><button class="btn main" type="submit" form="wname">Save</button>' });
  const f = d.el.querySelector('#wname'), say = f.querySelector('.say');
  d.foot.querySelector('[data-no]').onclick = () => d.close();
  f.nm.oninput = () => { say.textContent = ''; say.className = 'say'; f.nm.removeAttribute('aria-invalid'); };
  f.nm.focus(); f.nm.select();
  f.onsubmit = async e => {
    e.preventDefault();
    const fail = t => { say.textContent = t; say.className = 'say bad'; f.nm.setAttribute('aria-invalid', 'true'); f.nm.focus(); };
    if (!f.nm.value.trim() || cleanName(f.nm.value, -1) === defaultName(-1)) return fail('Give it a name, so you can tell it from the others.');
    const name = cleanName(f.nm.value, 0);
    const taken = state.wallets.list.find(x => x.id !== id && sameName(x.name, name));
    if (taken) return fail(`Another wallet is already called “${taken.name}”. Pick a different name.`);
    try { await host.renameWallet(id, name); } catch (err) { return fail(err.message); }
    state.wallets = await host.wallets(); d.close(); renamed(); toast(`Renamed to ${name}.`, 'good');
  };
}
// Removing deletes the locked file from this browser. For a wallet with keys, the 24 words (or its file and password)
// are the only way back, so the button stays off until the owner says they have them.
function removeWallet(id) {
  const w = state.wallets.list.find(x => x.id === id); if (!w) return;
  // A wallet with keys is removed only through the checked flow in Security > Wallet file (typing "Delete my
  // account"), which needs it open: the open one goes there at once, another one asks its password first.
  if (w.kind !== 'watch') {
    if (id !== state.wallets.current || !isUnlocked()) { askPassword(id, 'remove'); return; }
    const drop = () => { const b = $('#drop'); if (b) b.click(); else if (screenOf() === 'security') setTimeout(drop, 60); };
    if (location.hash === '#/security/file') drop(); else { location.hash = '#/security/file'; setTimeout(drop, 60); }
    return;
  }
  const keys = false;
  const d = modal({ title: keys ? `Remove ${w.name}?` : `Stop watching ${w.name}?`,
    body: keys ? `<p class="sub">Its locked file is deleted from this ${kept()}. After that, its 24 words, or a saved copy of its wallet file and its password, are the only way back. Without them, its coins are lost for good.</p><p class="hint mt">Your other wallets stay as they are.</p><label class="check mt"><input type="checkbox" id="sure"> I have this wallet’s 24 words, or its wallet file and password.</label>`
      : `<p class="sub">The address <span class="mono">${esc(cut(w.address, 8, 6))}</span> leaves this ${kept()}. Nothing can be lost: there are no keys here.</p>`,
    foot: `<p class="say" role="status"></p><button class="btn" type="button" data-no>Keep it</button><button class="btn ${keys ? 'danger ' : ''}main" type="button" data-yes${keys ? ' disabled' : ''}>${keys ? 'Remove it' : 'Stop watching'}</button>` });
  const yes = d.foot.querySelector('[data-yes]');
  d.el.querySelector('#sure')?.addEventListener('change', e => { yes.disabled = !e.target.checked; });
  d.foot.querySelector('[data-no]').onclick = () => d.close();
  yes.onclick = async () => {
    d.busy = true; yes.disabled = true;
    try {
      const open = id === state.wallets.current;
      await host.removeWallet(id, w.kind);
      d.busy = false; d.close(); state.wallets = await host.wallets(); forgetFaucet([w.address], !state.wallets.list.length);
      if (open) { await reopen(); lock(); go(state.vault ? '#/overview' : '#/welcome'); }
      else { state.wallets = await host.wallets(); accountsChanged(); }
      toast(`${w.name} was removed from this ${kept()}.`, 'good');
    } catch (err) { d.busy = false; yes.disabled = false; const s = d.foot.querySelector('.say'); s.textContent = err.message; s.className = 'say bad'; }
  };
}
Object.assign(accountActs, { openWallet, logout: () => lock(), switchWallet, renameWallet, removeWallet, add: newAccount, rename: renameAccount, setName, use: useAccount, hide: hideAccount, show: showAccount, find: findAccounts });
// The desktop app has one window and no back button, so links to websites open outside it.
if (DESKTOP) addEventListener('click', e => { const a = e.target.closest?.('a[href^="https://"]'); if (a) { a.target = '_blank'; a.rel = 'noopener'; } }, true);

// Moving between the tabs of one screen (Send: New payment / Address book) swaps only what is under the tabs.
// The header picture and the scroll place stay, so the page doesn't flash as if it had reloaded.
let shown = '', headEnd = null;
const screenOf = () => location.hash.split('/')[1] || '';
function swapUnderTabs(view, html) {
  const page = view.querySelector(':scope > .page'), oldTabs = page?.querySelector(':scope > nav.tabs');
  if (!oldTabs) return false;
  const t = document.createElement('div'); t.innerHTML = html;
  const newTabs = t.querySelector(':scope > nav.tabs'); if (!newTabs) return false;
  const oldText = page.querySelector(':scope > .plate .plate-text'), newText = t.querySelector(':scope > .plate .plate-text');
  if (oldText && newText && oldText.innerHTML !== newText.innerHTML) oldText.innerHTML = newText.innerHTML;
  while (oldTabs.nextSibling) oldTabs.nextSibling.remove();
  const rest = document.createElement('div'); rest.className = 'tabbed';
  while (newTabs.nextSibling) rest.append(newTabs.nextSibling);
  oldTabs.replaceWith(newTabs); page.append(...rest.childNodes);
  return true;
}
async function render() {
  const mine = ++drawn;
  const cameFrom = state.lastScreen;
  let place = null;
  if (!stepKey()) {
    // a new step. A payment opened from a list also notes that list, for its Back link.
    const from = isTx(location.hash) && state.vault && cameFrom && !isTx(cameFrom) && (isUnlocked() || isWatch()) ? cameFrom : undefined;
    window.history.replaceState({ ...window.history.state, step: `${Date.now().toString(36)}-${++steps}`, ...(from && { txFrom: from }) }, '');
  } else if (location.hash !== cameFrom) place = places.get(stepKey()) ?? null; // a step come back to
  let screen = pick(); if (!screen) return; // the address was corrected; hashchange draws again
  if (screen.later) {
    try { screen = await screen.later; } catch { if (mine === drawn) toast('This screen couldn’t be loaded. Check your internet connection, then reload the page.', 'bad'); return; }
    if (mine !== drawn) return;
  }
  ends.forEach(end => end()); ends = [];
  current = screen;
  closeNav();
  // With a wallet open, start screens (adding a wallet) sit inside the app as plain pages; otherwise they are bare.
  const inApp = Boolean(screen.bare) && inside(), bare = Boolean(screen.bare) && !inApp;
  if (!screen.bare) state.lastScreen = location.hash;
  document.body.classList.toggle('bare', bare);
  document.body.classList.toggle('adding', inApp);
  shell();
  const view = $('#view');
  view.classList.remove('stalled');
  if (!view.dataset.sc) { view.dataset.sc = 1; view.addEventListener('scroll', () => view.parentElement.classList.toggle('scrolled', view.scrollTop > 24), { passive: true }); }
  queueMicrotask(() => view.parentElement.classList.toggle('scrolled', view.scrollTop > 24));
  const here = bare ? '' : screenOf();
  if (here && here === shown && swapUnderTabs(view, screen.html)) {
    eyes(view); dropdowns(view);
    // only what is new under the tabs gets its moving parts started; the header keeps its own
    const fresh = [...view.querySelector(':scope > .page').children].filter(c => !c.matches('.plate'));
    ends.push(animate({ querySelectorAll: s => fresh.flatMap(c => [...(c.matches(s) ? [c] : []), ...c.querySelectorAll(s)]) }));
  } else {
    headEnd?.(); headEnd = null;
    view.innerHTML = bare ? screen.html : inApp ? `<div class="page addflow">${screen.html}</div>${foot()}` : `<div class="page">${screen.html}</div>${foot()}`;
    view.scrollTop = 0; if ((here !== shown || bare) && document.scrollingElement) document.scrollingElement.scrollTop = 0; // a new screen starts at its top, on phones too
    eyes(view); dropdowns(view);
    headEnd = animate(view);
    if (place && (place.v || place.d)) putBack(view, place, mine);
  }
  shown = here;
  try {
    await screen.run?.(end => ends.push(end));
    if (mine === drawn && screen.live && state.status && !network().problem) await freshen(screen, mine);
  } catch (e) {
    if (mine === drawn && $('#view')) $('#view').querySelector('.page, .stage-body')?.insertAdjacentHTML('beforeend', `<div class="note bad mt">${esc(e.message)}</div>`);
  }
}

// The open screen's numbers come from the node. When that request fails the screen says so at its top, with a button
// that asks again, and no spinner is left turning. The next good answer takes the notice away.
async function freshen(screen = current, mine = drawn) {
  const view = $('#view');
  try { await screen.live(); if (mine === drawn) { $('#loadfail')?.remove(); view?.classList.remove('stalled'); } }
  catch (e) {
    if (mine !== drawn || !view) return;
    let box = $('#loadfail');
    if (!box) {
      box = document.createElement('div'); box.id = 'loadfail';
      const pg = view.querySelector('.page, .stage-body'); if (!pg) return;
      const head = pg.querySelector(':scope > .plate, :scope > .ph, :scope > .tabs');
      if (head) head.after(box); else pg.prepend(box);
    }
    view.classList.add('stalled');
    tryAgain(box, { title: 'This screen may be out of date', text: e?.message || 'The node didn’t answer properly.', again: () => freshen(screen, mine) });
  }
}

// Every few seconds: the node's status. When a block arrives or a payment starts waiting, the screen updates.
let checking = false, lastTip = { id: null, at: 0 };
// The node connection as a small dot on the wallet picture in the rail (green, amber, red), said in words too.
function netState(kind, text) {
  NET.kind = kind === 'up' ? 'up' : kind === 'down' ? 'down' : 'soon';
  NET.say = NET.kind === 'up' ? 'Connected to the node' : NET.kind === 'down' ? (/^offline$/i.test(text) ? 'Offline: no answer from the node' : text) : text;
  $$('.sgdot').forEach(d => { d.className = `sgdot ${NET.kind}`; d.title = NET.say; });
  wire('#acct', b => { if (b.dataset.label) b.setAttribute('aria-label', `${b.dataset.label}. ${NET.say}`); });
  wire('#net', el => { el.className = `netstate ${kind}`; el.title = text; const t = el.querySelector('.txt'); if (t) t.textContent = text; });
  wire('#hstat', el => {
    el.className = `hstat ${kind === 'up' ? 'live' : kind === 'down' ? 'down' : 'soon'}${onTest() ? '' : ' real'}`; el.title = text; el.lastElementChild.textContent = netName() || here().label;
    // phones show only the dot, so the connection is said for screen readers too
    if (!el.querySelector('.sr')) el.firstElementChild.insertAdjacentHTML('afterend', '<span class="sr"></span>');
    el.querySelector('.sr').textContent = `${text}. `;
  });
  wire('#nettag', tag => {
    const n = here(), name = netName();
    tag.textContent = name; tag.hidden = !name; tag.classList.toggle('wait', name === 'Practice network'); tag.classList.toggle('real', Boolean(name) && !onTest());
    tag.title = !name ? '' : name === 'Practice network' ? 'A private practice network.' : !onTest() ? 'The Nostra mainnet. N here is real.' : n.id === 'rehearsal' ? 'A network with the mainnet’s rules. Its N has no value.' : name === n.label ? `${n.title}. Its N has no value.` : '';
  });
  // What the page says about the network follows it: the footer's line and its faucet link, and the explorer's links.
  $$('.appfoot').forEach(f => { if (f.dataset.net !== here().id) f.outerHTML = foot(); });
  explorerLinks();
  $$('.pnet').forEach(t => { t.outerHTML = netChip(); });
  $$('.face .unit').forEach(u => { u.innerHTML = netTag(); });
  netTop();
}
// A clear notice when the node doesn't answer, or answers for another network, with a retry and a way to Settings.
const nodeForm = el => el.querySelector('a[href="#/settings"]')?.addEventListener('click', () => {
  if (!location.hash.startsWith('#/settings')) return;
  $('#nf')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); $('#nf input')?.focus({ preventScroll: true });
});
// On the website the network is a switch, Mainnet | Testnet, at the top of every screen: in the header, and on phones in
// a row of its own. An open wallet on the testnet also says that its coins have no value, with one press to the mainnet.
// While a new wallet is being made it is out of the way, so its words aren't lost by a press.
function netTop() {
  const web = !DESKTOP && webChoices().length > 1;
  for (const id of ['#nettop', '#netrow']) wire(id, el => {
    el.hidden = !web; if (!web) return;
    const now = here().id, b = el.querySelector(`[data-n="${now}"]`);
    if (!b) el.innerHTML = netSwitch(`${id.slice(1)}s`);
    else if (b.getAttribute('aria-pressed') !== 'true') for (const x of el.querySelectorAll('[data-n]')) x.setAttribute('aria-pressed', String(x === b)); // the same buttons, so focus stays
  });
  wire('#testline', el => { el.hidden = !web || here().id !== 'testnet' || !(isUnlocked() || isWatch()); });
}
for (const id of ['#nettop', '#netrow', '#testline', '#offline']) wire(id, el => onNetSwitch(el, toast));
// After the switch: the same screen, drawn again for the other network. A payment's own page belongs to the network it
// was made on, so that one goes to the list. Whatever was open over the screen (a payment to confirm) is closed.
let toldOnce = false;
// "Skip to the content" (index.html): the first stop for the keyboard. The address bar keeps its screen (#/…), so the link
// only moves the focus to the screen itself.
$('.skip')?.addEventListener('click', e => { e.preventDefault(); $('#view')?.focus(); });
addEventListener('networkchange', () => {
  for (const dlg of document.querySelectorAll('dialog[open]')) { try { dlg.close(); } catch { dlg.remove(); } }
  checking = false; lastTip = { id: null, at: 0 }; places.clear();
  if (!document.body.classList.contains('bare')) {
    toast(`You are on the ${here().label.toLowerCase()}.${toldOnce ? '' : ' Same wallet, same address, separate coins.'}`, 'good'); toldOnce = true;
  }
  if (isTx(location.hash)) location.replace('#/history'); else render();
  netState('sync', 'Connecting…');
  if (me() && (isWatch() || isUnlocked())) loadAccount().catch(() => {});
  check();
});
// Keys without 24 words, from an older wallet, work on one network only (core/networks.js). Whole sentences for each, so
// they can be translated. The switch takes the person to the network where the wallet works.
const ONE_ONLY = {
  testnet: { title: 'This wallet works on the testnet only.', line: 'It holds keys without 24 words, from an older wallet. It can’t send on the mainnet, so don’t receive mainnet coins with it. Make a wallet with 24 words for that.', go: 'Go to the testnet' },
  mainnet: { title: 'This wallet works on the mainnet only.', line: 'It holds keys without 24 words, from an older wallet. It can’t send on the testnet. Make a wallet with 24 words for that.', go: 'Go to the mainnet' },
};
const OTHER_FILE = 'This wallet is for another network';
function offline(error, wrong = null, behind = '') {
  document.body.classList.toggle('is-offline', Boolean(error || wrong));
  wire('#offline', el => {
    const only = !DESKTOP && wrong?.[0] === OTHER_FILE && !error && network().problem === '' ? ONE_ONLY[networkNamed(fileNetwork(state.vault, state.seen))?.id] : null;
    el.classList.toggle('choice', Boolean(only)); el.setAttribute('role', only ? 'region' : 'alert');
    if (only) { // nothing is broken: a calm note, not an error
      if (el.dataset.only !== only.title || el.hidden) { el.dataset.only = only.title; el.classList.remove('calm', 'net'); el.innerHTML = `<div class="ch-t"><b>${only.title}</b><span>${only.line}</span></div><div class="row"><button class="btn main" type="button" data-n="${networkNamed(fileNetwork(state.vault, state.seen)).id}">${only.go}</button></div>`; }
      el.hidden = false; document.body.classList.remove('is-offline'); return;
    }
    delete el.dataset.only; if (!error) delete el.dataset.says;
    el.classList.toggle('calm', Boolean(behind && !wrong && !error));
    el.classList.toggle('net', Boolean(wrong)); // another network: the reason stays in view on every screen
    if (behind && !wrong && !error) { // not a fault, but what the wallet shows may be old or not real
      el.innerHTML = `<div><b>${esc(behind[0])}</b><span>${esc(behind[1])}</span></div><div class="row">${DESKTOP ? '<a class="btn sm" href="#/settings">Open settings</a>' : ''}</div>`;
      el.hidden = false; return;
    }
    if (wrong) { // the node, or the wallet file, is on another network: nothing is signed or sent, and there is no button to go on anyway
      el.innerHTML = `<div><b>${esc(wrong[0])}</b><span>${esc(wrong[1])}</span></div>
        <div class="row">${DESKTOP ? '<a class="btn sm" href="#/settings">Open settings</a>' : ''}<button class="btn sm ghost" type="button" data-retry>Try again</button></div>`;
      el.querySelector('[data-retry]').onclick = () => check(); nodeForm(el);
      el.hidden = false; return;
    }
    if (!error) { el.hidden = true; return; }
    const where = DESKTOP ? (state.settings?.node ?? 'the saved address') : new URL(node.base, location.href).href;
    const why = `${error.message || 'It didn’t answer.'}`, says = `${why}|${where}|${Boolean(state.status)}`;
    if (!el.hidden && el.dataset.says === says) return; // the same as before: the button keeps its focus, and nothing is read out again
    el.dataset.says = says;
    el.innerHTML = `<div><b>No usable answer from the node</b><span>${esc(why)} Asked <span class="mono">${esc(where)}</span>.${DESKTOP ? ' Start the node, or change its address in Settings.' : ''}${state.status ? ' What you see here is from its last answer.' : ''}</span></div>
      <div class="row">${DESKTOP ? '<a class="btn sm" href="#/settings">Open settings</a>' : ''}<button class="btn sm ghost" type="button" data-retry>Try again</button></div>`;
    el.querySelector('[data-retry]').onclick = () => check(); nodeForm(el);
    el.hidden = false;
  });
}
let refused = false; // the last answer was from a node this wallet doesn't use
async function check() {
  if (checking) return; checking = true;
  try {
    // the network's description is asked for at the same time as the status, not after it (one wait instead of two)
    const [now, nw] = await Promise.all([node.status(), state.network ? null : node.network().catch(() => null)]);
    // Coming back after being offline counts as a change too, so the open screen (Send's balance) refreshes at once.
    const changed = now.tip !== state.status?.tip || now.waiting !== state.status?.waiting || state.online === false, first = !state.status;
    state.status = now; state.online = true;
    if (now.tip !== lastTip.id) lastTip = { id: now.tip, at: Date.now() };
    if (nw && !state.network) state.network = nw;
    // No new block for 10 minutes on a network that aims for one every few seconds or minutes: probably catching up or stalled.
    const quiet = Date.now() - lastTip.at > 10 * 60_000;
    // The node's network is read against this wallet's own list and the network it is set to. A wallet with 24 words works
    // on every network; one with keys alone keeps to its own (core/networks.js). Otherwise nothing is signed or sent.
    const read = network(), mine = read.network && !read.problem ? fileProblem(state.vault, read.network, state.seen, state.info?.kind) : '';
    state.wrongNet = read.problem ? `${read.text} Nothing is signed or sent here.` : mine;
    const mad = !read.problem && read.network ? heightProblem(read.network, now.height) : ''; // a block the clock can't explain (core/trust.js)
    if (mad && now.height > 0) state.wrongNet = `${mad.replace(' Nothing was signed.', '')} Nothing is signed or sent here.`;
    const wrong = mad && now.height > 0 ? ['This node’s newest block can’t be right', `${mad.replace(' Nothing was signed.', '')} Nothing is signed or sent here. Check this device’s clock too.`] : read.problem ? ['This node is on another network', state.wrongNet] : mine ? [OTHER_FILE, mine] : null;
    // A node that is still reading the chain, or a private practice network, is said plainly: what shows may be old or not real.
    const practice = read.network?.kind === 'practice', catching = now.synced === false && !practice;
    const behind = catching ? ['This node is still catching up', `It is at block ${nf(now.height)} and is still reading the chain from other nodes. Balances and payments here may be out of date until it has caught up.`]
      : practice ? ['Practice network', `This node is on “${read.network.name}”, a private network for developers, not the Nostra testnet.`] : '';
    netState(mad && now.height > 0 ? 'down' : read.problem ? 'down' : quiet || catching ? 'sync' : 'up', mad && now.height > 0 ? 'The node’s newest block can’t be right' : read.problem ? 'Another network' : catching ? `Catching up, at block ${nf(now.height)}` : quiet ? `Waiting for blocks, at ${nf(now.height)}` : `Connected, block ${nf(now.height)}`);
    offline(null, wrong, behind);
    // A node that was refused (another network, a mad block) and is right again: the screen refreshes now, not at the next block.
    const back = refused; refused = Boolean(read.problem || (mad && now.height > 0));
    if (((changed && !mad) || first || (back && !refused) || $('#loadfail')) && !read.problem && current?.live && (isUnlocked() || isWatch())) await freshen();
    else if ((changed || first) && current?.conn) current.conn(); // Settings while locked
  } catch (e) {
    const was = state.online; state.online = false;
    netState('down', 'Offline');
    offline(e);
    if (was !== false) current?.conn?.(); // Settings' Connection box says so too
  }
  checking = false;
}

async function minerPill() {
  if (!host.miner) return;
  try {
    const s = await host.miner.state(); state.miner = s;
    const p = $('#minepill'); if (!p) return;
    p.hidden = !s.on;
    if (s.on) p.innerHTML = `${icon('pick')}<span class="txt">Mining, ${speed(s.speed)} H/s</span>`;
  } catch { /* closed */ }
}

// Keyboard: 1–6 open the screens, L locks, ? lists the keys.
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.body.classList.contains('bare') || document.body.classList.contains('adding') || document.querySelector('dialog[open]')) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable], [role=listbox]')) return;
  if (/^[1-9]$/.test(e.key) && KEYS[Number(e.key) - 1]) { location.hash = `#/${KEYS[Number(e.key) - 1]}`; e.preventDefault(); }
  else if (e.key === 'l' || e.key === 'L') { if (isUnlocked()) lock(); }
  else if (e.key === '[') { if (matchMedia('(min-width: 861px)').matches) { fold(); e.preventDefault(); } }
  else if (e.key === '?') {
    modal({ title: 'Keyboard shortcuts', body: `<dl class="kv">${KEYS.map((k, i) => `<div><dt><kbd>${i + 1}</kbd></dt><dd>${NAV.find(n => n[0] === k)[1]}</dd></div>`).join('')}<div><dt><kbd>L</kbd></dt><dd>Log out</dd></div><div><dt><kbd>[</kbd></dt><dd>Collapse or expand the side bar</dd></div><div><dt><kbd>?</kbd></dt><dd>This list</dd></div><div><dt><kbd>Esc</kbd></dt><dd>Close a dialog</dd></div></dl>`, foot: '<button class="btn" type="button" data-close>Close</button>' }).foot.querySelector('[data-close]').onclick = e2 => e2.target.closest('dialog').close();
  }
});

// Locking (Log out, auto-lock) redraws the screen, except a quiet lock while another wallet is opened in its place:
// that screen is redrawn once the new wallet is in.
function quietLock() { state.quietLock = true; try { lock(); } finally { state.quietLock = false; } }
whenLocked(() => {
  if (state.quietLock) return;
  // Nothing of the open wallet stays on screen or within reach: a signed payment waiting for "Send", the Wallets
  // list with its names and balances, any other dialog.
  for (const dlg of document.querySelectorAll('dialog[open]')) { try { dlg.close(); } catch { dlg.remove(); } }
  state.paying = false; state.payWait = null; state.draft = null;
  // Words of a wallet that wasn't finished are gone with the lock: said, so a paper with them isn't trusted.
  if (state.adding) toast('The wallet locked while you were away, so this step starts again. If you wrote down new words before, don’t use them: they are no longer valid.', 'bad');
  render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFiles(); }); // what another tab saved meanwhile
// Browser translation leaves addresses, ids and commands alone.
new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.querySelectorAll) for (const el of [...(n.matches('.mono, code') ? [n] : []), ...n.querySelectorAll('.mono:not([translate]), code:not([translate])')]) { el.setAttribute('translate', 'no'); el.classList.add('notranslate'); } }).observe(document.body, { childList: true, subtree: true });
addEventListener('hashchange', render);
addEventListener('redraw', render);
addEventListener('mining', minerPill);
addEventListener('nodechange', () => check()); // Settings saved another node: ask it now, not at the next tick

// Up to 19d the offline helper kept older versions' modules beside the new ones and offered the older first; the browser refuses
// those, so the page stayed empty offline until the new helper (sw.js) had everything. Those older modules go at once.
async function dropOldModules() {
  const { imports } = JSON.parse(document.querySelector('script[type=importmap]').textContent), now = new Set(Object.values(imports));
  for (const name of await caches.keys()) if (name.startsWith('nostra-wallet-shell-')) {
    const store = await caches.open(name);
    for (const r of await store.keys()) { const u = new URL(r.url); if (u.pathname in imports && !now.has(u.pathname + u.search)) await store.delete(r); }
  }
}

// The first screen is up once its styles, fonts and picture are in (at most 1.5 s): "booted" tells the loader
// (ui/js/load.js) it may glide the N into the logo, so the screen never jumps as it appears.
async function firstPaint() {
  const css = [...document.querySelectorAll('link[rel=stylesheet]')].map(l => (l.sheet ? 0 : new Promise(r => { l.addEventListener('load', r, { once: true }); l.addEventListener('error', r, { once: true }); })));
  // the screen's big picture (the scene, or the strongbox on Overview), loaded and decoded, so it doesn't pop in after the loader
  const pics = [...document.querySelectorAll('#view .scena img, #view .vault img, #view .stage-art img')].slice(0, 2).map(i => i.decode?.().catch(() => {}));
  await Promise.race([Promise.all([...css, document.fonts?.ready, ...pics]), new Promise(r => setTimeout(r, 1500))]);
  document.documentElement.classList.add('booted');
  performance.mark('nostra-ready');
  $('#view')?.removeAttribute('aria-busy');
}

// Screens open at once: once the first screen is up and the browser is idle, the other screens' files and pictures
// are fetched ahead, one by one. Pointing at (or pressing) a screen link fetches and decodes that screen's
// picture straight away. Data savers and 2G connections get the files only. Each screen's picture, as its page()
// call names it (a hint: a wrong name only costs a wasted fetch).
const WARM = { overview: ['./screens/overview.js', 'cista', 'sera'], send: ['./screens/wallet.js', 'scena-trutina'], receive: ['./screens/wallet.js', 'scena-cista'],
  history: ['./screens/wallet.js', 'scena-horologium'], security: ['./screens/security.js', 'scena-claustrum', 'porta'], settings: ['./screens/settings.js', 'scena-rotae'] };
const lite = () => { const c = navigator.connection; return Boolean(c?.saveData) || /2g/.test(c?.effectiveType ?? ''); };
const warmed = new Map();
function warm(k, now = false) {
  const w = WARM[k]; if (!w || !state.vault) return Promise.resolve();
  if (!warmed.has(k)) {
    import(w[0]).catch(() => {}); // a refused file is handled when the screen really opens (see stale above)
    warmed.set(k, lite() ? [] : w.slice(1).map(a => { const i = new Image(); i.decoding = 'async'; i.src = `ui/art/${a}.webp`; return i; }));
  }
  const imgs = warmed.get(k);
  return Promise.all(imgs.map(i => (now ? (i.dec ??= i.decode().catch(() => {})) : i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))));
}
function warmUp() {
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 300));
  const order = KEYS.filter(k => k !== screenOf());
  const next = () => { const k = order.shift(); if (k) idle(() => warm(k).then(() => setTimeout(next, 150))); };
  // not while the loader is still gliding: its frames come first
  const begin = () => setTimeout(document.documentElement.classList.contains('n-loading') ? begin : next, 300);
  begin();
  const intent = e => { const a = e.target.closest?.('a[data-k], a[href^="#/"]'); if (a) warm((a.dataset.k || a.getAttribute('href').split('/')[1] || '').split('?')[0], true); };
  for (const t of ['pointerover', 'pointerdown', 'focusin']) addEventListener(t, intent, { passive: true });
}

async function start() {
  try {
    state.hello = await host.hello();
    state.settings = await host.settings();
    if (state.settings.adapter) useAdapter(state.settings.adapter);
    setAutoLock(state.settings.autoLock ?? 10);
    state.wallets = await host.wallets();
    state.vault = await host.loadVault(); state.wallets.current = host.opened?.() ?? state.wallets.current; // named by what was opened
    await loadData();
  } catch (e) {
    $('#view').innerHTML = `<div class="note bad" style="margin:40px">${esc(e.message)}</div>`; firstPaint(); return;
  }
  // The node's status, the account and the first screen's files are all asked for at once, not one after another.
  // render() draws the screen as soon as its file is in; whichever finishes last fills in the numbers.
  if (me() && (isWatch() || isUnlocked())) loadAccount().catch(() => {});
  netState('sync', 'Connecting…'); // the right network's name before its first answer
  await Promise.all([check(), render()]);
  await firstPaint();
  // Every 3 s while the wallet is in view; every 30 s while the tab is hidden, and at once when it comes back.
  let ticks = 0;
  setInterval(() => { if (!document.hidden || ++ticks % 10 === 0) check(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); minerPill(); } });
  setInterval(() => { if (!document.hidden) minerPill(); }, 3000); minerPill();
  warmUp();
  // The miner lives in its own app now; the wallet no longer starts or shows one.
  // Website mode: the offline helper, so the wallet opens as an installed app without a connection.
  if (!DESKTOP && 'serviceWorker' in navigator && isSecureContext) {
    // Only this wallet's own helper file may stay installed.
    navigator.serviceWorker.getRegistrations().then(all => { for (const r of all) { const w = r.active ?? r.waiting ?? r.installing; if (w && new URL(w.scriptURL).pathname !== '/sw.js') r.unregister(); } }).catch(() => {});
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    dropOldModules().catch(() => {});
  }
}
start();
