// Settings, in five groups: the accounts (list, rename, hide, add), the wallet (backup, watch, lock), this device (look, auto-lock, payment links,
// keyboard), the network (node, connection, what the node can do) and about. Every setting is one row: what it is and
// a short line on the left, its control or value on the right.
import { $, copyBtn, download, esc, icon, nf, onSubmit, toast } from '../dom.js';
import { autoLockMinutes, isUnlocked, lock, setAutoLock } from '../keys.js';
import { freshVault, accountActs, amount, go, here as netHere, host, isWatch, me, needs, netSwitch, node, onNetSwitch, page, redraw, reopen, shownAccounts, state, tryAgain } from '../state.js';
import { sigil } from '../sigil.js';
import { NAME_MAX, defaultName } from '../../../core/accounts.js';
import { useAdapter } from '../host.js';
import { webChoices } from '../../../core/networks.js';
import { setTheme, themeChoice } from '../theme.js';
import { cut } from '../../../core/money.js';
// The header's moon button changes the theme too: the choice shown here follows it.
addEventListener('theme', () => { const t = $('#themes'); if (t) for (const x of t.children) x.setAttribute('aria-pressed', String(x.dataset.t === themeChoice())); });

const FEATURES = [
  ['send', 'Send and receive'],
  ['signedPayments', 'Show and check both signatures'],
  ['mining', 'Mining'],
  ['faucet', 'Faucet'],
  ['phraseBackup', '24-word backup'],
  ['keyChange', 'Change keys, keep the address'],
  ['keysOnce', 'Keys stored on chain once'],
];
const MINUTES = [1, 5, 10, 15, 30, 60];
const mins = m => `${m} minute${m > 1 ? 's' : ''}`;

// One row: the name (a <label> when it names a field), an optional line under it, and the control or value.
// Node links: the networks whose nodes encrypt them. A practice network's own node may not.
const PROTECTED_LINKS = ['mainnet', 'rehearsal', 'testnet'];
const LINKS = 'Encrypted (ChaCha20-Poly1305), with keys agreed by X25519 and ML-KEM-768 (post-quantum) together; each node proves its key with ML-DSA-65.';
// Drawn for the network in use; redrawn by the screen once the node has said which network that is.
const featRows = () => FEATURES.filter(([k]) => k !== 'faucet' || netHere().faucet).map(([k, name]) => `<div class="set-r set-d"><div class="set-t"><b>${name}</b></div><div class="set-c">${node.features[k] ? '<span class="tag ok">Yes</span>' : needs()}</div></div>`).join('');
const linksRow = () => {
  const net = netHere(), on = PROTECTED_LINKS.includes(net.id), opts = { id: `links-${net.id}` };
  return on
    ? row('Links between nodes', `${LINKS} A node set to run without it still connects, unencrypted. Blocks and payments are checked the same either way.`, '<span class="tag ok">Live</span>', opts)
    : row('Links between nodes', `The ${esc(net.label.toLowerCase())}’s nodes talk to each other unencrypted. On the mainnet the links are ${LINKS.charAt(0).toLowerCase()}${LINKS.slice(1)} Blocks and payments are checked the same either way.`, '<span class="tag wait">Mainnet</span>', opts);
};
const row = (name, text = '', control = '', { id = '', cls = '', field = '' } = {}) =>
  `<div class="set-r${cls ? ` ${cls}` : ''}"${id ? ` id="${id}"` : ''}><div class="set-t">${field ? `<label for="${field}">${name}</label>` : `<b>${name}</b>`}${text ? `<p>${text}</p>` : ''}</div>${control ? `<div class="set-c">${control}</div>` : ''}</div>`;
// One group: the Latin word over the English name and a line, then its panels.
const group = (key, la, title, line, body) =>
  `<section class="set-sec" id="set-${key}" aria-labelledby="set-${key}-h"><header class="set-h"><h2 id="set-${key}-h"><span lang="la">${la}</span>${title}</h2>${line ? `<p>${line}</p>` : ''}</header><div class="set-b">${body}</div></section>`;
const addr = a => `<span class="set-addr"><span class="mono">${esc(cut(a, 8, 6))}</span>${copyBtn(a, 'Copy address')}</span>`;

// Accounts: every account with its portrait, name, short address and balance. Names change in place; any account
// but the first can be hidden, which only takes it off the lists. Balances are kept between redraws so nothing flickers.
const balances = new Map();
addEventListener('networkchange', () => balances.clear()); // each network has balances of its own
const balOf = a => (balances.has(a) ? amount(balances.get(a), 4) : '<span class="acc-wait" aria-label="Asking the node">…</span>');
function accountRow(a, hidden = false) {
  const on = a.index === state.active;
  const acts = hidden ? `<button class="btn" type="button" data-show>Show again</button>`
    : `${on ? `<span class="acc-on">${icon('check')} In use</span>` : `<button class="btn" type="button" data-use aria-label="Switch to ${esc(a.name)}">Switch</button>`}<button class="more" type="button" data-ren aria-label="Rename ${esc(a.name)}">Rename</button>${a.index ? `<button class="more" type="button" data-hide aria-label="Hide ${esc(a.name)}">Hide</button>` : '<span class="more acc-gap" aria-hidden="true">Hide</span>'}`;
  return `<div class="set-r acc-r${on ? ' on' : ''}${hidden ? ' off' : ''}" data-i="${a.index}">
    <div class="acc-who"><span class="acc-pic">${sigil(a.address, 40)}</span><div class="acc-t"><div class="acc-nm"><b class="acc-n">${esc(a.name)}</b></div>${addr(a.address)}</div></div>
    <div class="set-c acc-c"><span class="acc-bal" data-bal="${esc(a.address)}">${balOf(a.address)}</span><div class="acc-act">${acts}</div></div></div>`;
}
function accountsBody() {
  const phrase = state.info?.kind === 'phrase', list = shownAccounts(), hidden = state.accounts.filter(a => !list.includes(a));
  return `<div class="k-panel sheet set-p acc-p">
      ${list.map(a => accountRow(a)).join('')}
      ${phrase
        ? `${row('Add an account', 'Its own address and its own two keys, made from your 24 words. You name it as you add it.', '<button class="btn main" type="button" id="acc-add">Add an account</button>', { cls: 'acc-add' })}
           ${row('Accounts from before', 'Restored on a new device? The same words bring back every account. This looks for ones that were used, a few seconds each.', '<button class="btn" type="button" id="acc-find">Look for accounts</button>', { cls: 'acc-find' })}
           <p class="say acc-say" id="acc-say" role="status"></p>`
        : row('More accounts', 'Extra accounts need a wallet made from 24 words. This one came from an older file.', '<span class="tag wait">No words</span>')}
    </div>
    ${hidden.length ? `<div class="k-panel sheet set-p acc-p acc-hid"><div class="set-cap"><h3>Hidden</h3><p>Off the lists, nothing more. Their coins stay at their addresses, and the 24 words always bring them back.</p></div>${hidden.map(a => accountRow(a, true)).join('')}</div>` : ''}`;
}
async function fillBalances() {
  await Promise.all(state.accounts.map(async a => {
    try { const r = await node.account(a.address); balances.set(a.address, BigInt(r?.balance ?? 0)); } catch { return; }
    for (const el of document.querySelectorAll(`[data-bal="${a.address}"]`)) el.innerHTML = amount(balances.get(a.address), 4);
  }));
}
// Wallets: every wallet in this browser, each with its own words and password. One is open at a time.
function walletRow(w) {
  const on = w.id === state.wallets.current, watch = w.kind === 'watch';
  const tag = watch ? '<span class="tag wait">Watch only</span>' : on && isUnlocked() ? '<span class="tag ok">Unlocked</span>' : '<span class="tag">Locked</span>';
  return `<div class="set-r acc-r${on ? ' on' : ''}" data-w="${esc(w.id)}">
    <div class="acc-who"><span class="acc-pic">${sigil(w.address, 40)}</span><div class="acc-t"><div class="acc-nm"><b class="acc-n">${esc(w.name)}</b>${tag}</div>${addr(w.address)}</div></div>
    <div class="set-c acc-c"><div class="acc-act">${on ? `<span class="acc-on">${icon('check')} Open</span>` : `<button class="btn" type="button" data-open aria-label="Open ${esc(w.name)}">Open</button>`}<button class="more" type="button" data-wren aria-label="Rename ${esc(w.name)}">Rename</button><button class="more" type="button" data-wdel aria-label="Remove ${esc(w.name)}">Remove</button></div></div></div>`;
}
const walletsBody = () => `<div class="k-panel sheet set-p acc-p">
    ${state.wallets.list.map(walletRow).join('')}
    ${row('Add a wallet', 'Make a new one, restore one from its 24 words, open a wallet file, or watch an address.', '<a class="btn" href="#/add">Add a wallet</a>', { cls: 'acc-add' })}
  </div>`;
// Rename in place: the name turns into a field with Save and Cancel. Enter saves, Escape cancels.
function renameInPlace(r, index) {
  const a = state.accounts.find(x => x.index === index); if (!a) return;
  const nm = r.querySelector('.acc-nm');
  nm.hidden = true;
  nm.insertAdjacentHTML('afterend', `<form class="acc-ren" novalidate><input name="nm" maxlength="${NAME_MAX}" value="${esc(a.name)}" placeholder="${esc(defaultName(index))}" aria-label="New name for ${esc(a.name)}" autocomplete="off" spellcheck="false"><button class="btn main">Save</button><button class="btn ghost" type="button" data-cancel>Cancel</button><p class="say" role="status"></p></form>`);
  const f = r.querySelector('.acc-ren'), say = f.querySelector('.say');
  const done = () => { f.remove(); nm.hidden = false; r.querySelector('[data-ren]')?.focus(); };
  f.nm.focus(); f.nm.select();
  f.nm.oninput = () => { say.textContent = ''; say.className = 'say'; f.nm.removeAttribute('aria-invalid'); };
  f.querySelector('[data-cancel]').onclick = done;
  f.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(); } };
  f.onsubmit = async e => {
    e.preventDefault();
    const problem = await accountActs.setName(index, f.nm.value);
    if (problem) { say.textContent = problem; say.className = 'say bad'; f.nm.setAttribute('aria-invalid', 'true'); f.nm.focus(); } else if (f.isConnected) done();
  };
}

export function settings(to) {
  let showConn = null; // fills the Connection box; set once the screen is drawn
  const desktop = host.kind === 'desktop', s = state.settings ?? {}, here = desktop ? 'computer' : 'browser';
  // The networks to choose from: on the desktop, those the app can open on; on the web, those with a web API.
  const nets = desktop ? (state.hello?.networks ?? []) : webChoices().map(n => ({ id: n.id, label: n.label })), netNow = desktop ? state.hello?.network : netHere().id;
  const watch = isWatch(), open = isUnlocked(), locked = Boolean(state.vault) && !watch && !open;
  const adapters = state.hello?.adapters ?? [{ name: node.adapter, title: node.title }];
  const phrase = state.info?.kind === 'phrase';

  // The wallet: what this device holds, in each of its three states.
  const wallet = watch
    ? `<div class="k-panel sheet set-p">
        ${row('Watching', `This ${here} just watches this address. It has no keys, so it can show the balance but can’t send.`, `${addr(state.vault.address)}<span class="tag wait">No keys</span>`)}
        ${row('Have the 24 words?', 'Restore the full wallet to send from this address.', '<a class="btn" href="#/restore">Restore from 24 words</a>')}
        ${row('Stop watching', 'Removes the address from here. Nothing can be lost, since there are no keys.', '<button class="btn" id="unwatch" type="button">Stop watching</button>')}
      </div>`
    : locked
      ? `<div class="k-panel sheet set-p">
          ${row('This wallet', 'The keys are wiped from memory. Unlock with your password to see accounts, the backup and the wallet file.', `${addr(state.vault.address)}<span class="tag">Locked</span>`)}
        </div>`
      : `<div class="k-panel sheet set-p">
          ${phrase
            ? row('24-word backup', 'Both keys come from these words. Show them, or check your paper against them.', '<a class="btn" href="#/security/backup">Open backup</a>')
            : row('24-word backup', 'This wallet came from an older file, so it has no words. Keep a copy of the wallet file instead.', '<span class="tag wait">No words</span>')}
          ${row('Password', 'Locks the wallet file with scrypt and AES-256-GCM.', '<a class="btn" href="#/security/lock">Change password</a>')}
          ${row('Wallet file', `A copy works together with its password.${desktop && state.hello?.data ? ` Kept in <span class="mono">${esc(state.hello.data)}</span>` : ` Kept in this ${here}.`}`, '<button class="btn" id="exp" type="button">Save a copy</button>')}
          ${row('Log out', 'Wipes the keys from memory until you unlock again.', '<button class="btn" id="locknow" type="button">Log out</button>')}
        </div>`;

  // This device: how it looks and behaves here.
  const device = `<div class="k-panel sheet set-p">
      ${row('Runs as', desktop ? 'The keys stay on this computer.' : 'The keys stay in this browser.', `<span class="set-v">${desktop ? 'Desktop app' : 'Website wallet'}</span>`)}
      ${row('Theme', 'System follows this device’s own setting.', `<div class="seg" id="themes" role="group" aria-label="Theme">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, t]) => `<button type="button" data-t="${k}" aria-pressed="${themeChoice() === k}">${t}</button>`).join('')}</div>`)}
      ${watch ? '' : row('Auto-lock', 'Locks the wallet after this long without a click or a key press. It also locks after a minute out of view, and when the computer sleeps.', `<select id="autolock">${MINUTES.map(m => `<option value="${m}"${m === autoLockMinutes() ? ' selected' : ''}>${mins(m)}</option>`).join('')}</select>`, { field: 'autolock' })}
      ${desktop ? '' : row('Payment links', 'Let this browser open <span class="mono">web+nostra:</span> payment links in this wallet. The browser asks you to confirm.', '<button class="btn" id="proto" type="button">Open payment links here</button>')}
      ${row('Keyboard', 'Press <kbd>1</kbd> to <kbd>5</kbd> to open screens and <kbd>L</kbd> to lock.', '<button class="btn" id="keys" type="button">Show all keys</button>', { cls: 'set-kbd' })}
    </div>`;

  // The network: the node (a form on the desktop), the live connection, and what the node can do.
  const network = `${desktop ? `<form class="k-panel sheet set-p" id="nf">
        ${row('Node address', 'Any Nostra node, on this computer or online.', `<input id="set-node" name="node" class="mono" value="${esc(s.node ?? '')}" autocomplete="off" spellcheck="false" autocapitalize="none">`, { field: 'set-node', cls: 'set-wide' })}
        ${row('Kind of node', 'How the app talks to it.', `<select id="set-adapter" name="adapter">${adapters.map(a => `<option value="${esc(a.name)}"${a.name === (s.adapter ?? node.adapter) ? ' selected' : ''}>${esc(a.title)}</option>`).join('')}</select>`, { field: 'set-adapter' })}
        <div class="set-r set-foot"><p class="say" role="status"></p><div class="set-c"><button class="btn main">Save and connect</button></div></div>
      </form>` : ''}
      <div class="k-panel sheet set-p">
        ${row('Network', `Your wallet and its address are the same on each network. The coins are separate. Testnet N are not real N.${desktop ? ' The wallet opens on the network chosen here, with that network’s own wallet files.' : ''}`, netSwitch('netpick'))}
        ${row('Connection', desktop ? '' : node.base.startsWith('/') ? `The node behind this website, at <span class="mono">${esc(location.origin + node.base)}</span>.` : `The ${esc(netHere().label.toLowerCase())} node, at <span class="mono">${esc(node.base)}</span>.`, '<span id="conntag"><span class="tag">Asking</span></span>', { cls: 'set-keep' })}
        <div id="conn" aria-live="polite"><div class="set-r set-d"><p class="loading"><span class="spin"></span> Asking the node…</p></div></div>
      </div>
      <div class="k-panel sheet set-p">
        <div class="set-cap"><h3>What this node can do</h3><p>Parts that wait for the chain are marked.</p></div>
        <div id="feats">${featRows()}</div>
      </div>`;

  // About: the cryptography in short, and the version on the desktop.
  const about = `<div class="k-panel sheet set-p">
      ${row('Payments', 'Every payment is signed twice, with lattice maths and with hash maths. Nodes refuse it unless both check out.', '<span class="set-v">ML-DSA-65 and SLH-DSA-SHA2-128s</span>')}
      ${row('Wallet file', 'Locked with your password. Each guess takes about a second.', '<span class="set-v">scrypt and AES-256</span>')}
      ${linksRow()}
      ${desktop ? row('Version', '', `<span class="set-v">${esc(state.hello?.version ?? '')}</span>`, { cls: 'set-d' }) : ''}
    </div>`;

  return {
    html: `${page({ title: 'Settings', art: 'gears', alt: 'Engraved gears around the Nostra N', la: 'Ordo', sub: desktop ? 'This copy runs as the desktop app. The node can be any Nostra node, on this computer or online.' : 'This copy runs as the website wallet. It asks Nostra’s public node for the network you pick.', acts: locked ? '<a class="btn main" href="#/unlock">Back to unlock</a>' : '' })}
      <div class="set">
        ${host.multi ? group('wallets', 'Arcae', 'Wallets', 'Each has its own 24 words and its own password. One is open at a time: opening another locks the one in use.', `<div class="acc-box" id="wal-box">${walletsBody()}</div>`) : ''}
        ${open && !watch ? group('accounts', 'Rationes', 'Accounts', `${host.multi && state.wallets.list.length > 1 ? `In ${esc(state.wallets.list.find(w => w.id === state.wallets.current)?.name ?? 'this wallet')}. ` : ''}Each has its own address. All of them come from the same 24 words.`, `<div class="acc-box" id="acc-box">${accountsBody()}</div>`) : ''}
        ${group('wallet', 'Arca', 'Your wallet', watch ? 'An address this ' + here + ' watches.' : `What this ${here} holds, and how it’s kept.`, wallet)}
        ${group('device', 'Machina', desktop ? 'This computer' : 'This browser', 'How the wallet looks and behaves here.', device)}
        ${group('network', 'Rete', 'Network', desktop ? 'The node this app talks to.' : 'The node this wallet talks to.', network)}
        ${group('about', 'Notitia', 'About', 'The post-quantum parts, in short.', about)}
      </div>`,
    async run(onEnd) {
      // Accounts: drawn again in place after any change, wherever it was made (here or in the rail menu).
      const wbox = $('#wal-box');
      if (wbox) {
        const redrawWallets = () => { if (wbox.isConnected) wbox.innerHTML = walletsBody(); };
        addEventListener('accounts', redrawWallets); onEnd?.(() => removeEventListener('accounts', redrawWallets));
        wbox.addEventListener('click', async e => {
          const b = e.target.closest('button'), id = b?.closest('[data-w]')?.dataset.w; if (!id) return;
          try {
            if (b.dataset.open !== undefined) await accountActs.switchWallet(id);
            else if (b.dataset.wren !== undefined) accountActs.renameWallet(id);
            else if (b.dataset.wdel !== undefined) accountActs.removeWallet(id);
          } catch (err) { toast(err.message, 'bad'); }
        });
        if (to === 'wallets') requestAnimationFrame(() => $('#set-wallets')?.scrollIntoView({ block: 'start' }));
      }
      const box = $('#acc-box');
      if (box) {
        const redrawAccounts = () => { if (!box.isConnected) return; box.innerHTML = accountsBody(); fillBalances(); };
        addEventListener('accounts', redrawAccounts); onEnd?.(() => removeEventListener('accounts', redrawAccounts));
        fillBalances();
        box.addEventListener('click', async e => {
          const b = e.target.closest('button'); const r = b?.closest('.acc-r'); const i = r ? Number(r.dataset.i) : -1;
          try {
            if (b?.id === 'acc-add') accountActs.add();
            else if (b?.id === 'acc-find') {
              const say = $('#acc-say'), was = b.innerHTML;
              b.disabled = true; b.innerHTML = '<span class="spin"></span> Looking…'; say.className = 'say acc-say';
              try {
                const found = await accountActs.find(t => { say.textContent = t; });
                const s = $('#acc-say'); if (s) { s.textContent = found.length ? `Found ${found.join(', ')}. ${found.length > 1 ? 'They’re' : 'It’s'} back on the list.${found.missed}` : found.none + found.missed; s.className = `say acc-say${found.length ? ' good' : ''}`; }
              } catch (err) { const s = $('#acc-say'); if (s) { s.textContent = err.message; s.className = 'say acc-say bad'; } }
              if (b.isConnected) { b.disabled = false; b.innerHTML = was; }
            }
            else if (b?.dataset.use !== undefined) await accountActs.use(i);
            else if (b?.dataset.ren !== undefined) renameInPlace(r, i);
            else if (b?.dataset.hide !== undefined) accountActs.hide(i);
            else if (b?.dataset.show !== undefined) await accountActs.show(i);
          } catch (err) { toast(err.message, 'bad'); }
        });
        if (to === 'accounts') requestAnimationFrame(() => $('#set-accounts')?.scrollIntoView({ block: 'start' }));
      }
      const show = async () => {
        // The answer can arrive after the person has left Settings: then there is nothing to fill in.
        const tag = $('#conntag'), box = $('#conn'), here = () => tag?.isConnected && box?.isConnected;
        try {
          const [st, nw] = await Promise.all([node.status(), node.network()]);
          if (!here()) return;
          if ($('#feats')) $('#feats').innerHTML = featRows(); // what the node can do is known once it has answered
          tag.innerHTML = '<span class="tag ok"><i class="d"></i>Online</span>';
          const d = (k, v) => `<div class="set-r set-d"><div class="set-t"><b>${k}</b></div><div class="set-c"><span class="set-v">${v}</span></div></div>`;
          box.innerHTML = d('Network', `${esc(nw.name)} <span class="sub">(${esc(st.network)})</span>`) + d('Height', nf(st.height)) + d('Peers', nf(st.peers)) + d('Mining', esc(nw.mining)) + d('Signatures', esc(nw.signatures)) + d('Node version', esc(nw.version));
        } catch (e) { if (!here()) return; tag.innerHTML = '<span class="tag need"><i class="d"></i>Offline</span>'; tryAgain(box, { text: e.message, again: show }); }
      };
      show(); showConn = show;
      $('#unwatch')?.addEventListener('click', () => accountActs.removeWallet(state.wallets.current)); // asks first, and names the address
      $('#proto')?.addEventListener('click', () => {
        try { navigator.registerProtocolHandler('web+nostra', `${location.origin}/#/pay/%s`); toast('Your browser will ask to confirm.', 'good'); } catch { toast('This browser can’t open payment links in a website.', 'bad'); }
      });
      $('#themes').onclick = e => {
        const b = e.target.closest('[data-t]'); if (!b) return;
        setTheme(b.dataset.t); for (const x of $('#themes').children) x.setAttribute('aria-pressed', x === b);
      };
      // The same auto-lock as Security > Password: saved at once.
      $('#autolock')?.addEventListener('change', async e => {
        const m = Number(e.target.value); setAutoLock(m);
        try { state.settings = await host.saveSettings({ ...state.settings, autoLock: m }); toast(`Locks after ${mins(m)}.`, 'good'); }
        catch { toast(`Locks after ${mins(m)} for this visit. This ${here} didn’t keep the choice.`, 'bad'); }
      });
      $('#exp')?.addEventListener('click', async () => { await freshVault(); download(`nostra-wallet-${state.vault.address.slice(-6)}.json`, JSON.stringify(state.vault, null, 2)); toast('Wallet file saved.', 'good'); });
      $('#locknow')?.addEventListener('click', () => lock());
      // The shortcut list is the one the ? key opens.
      // Picking a network: the web wallet reloads on that network's node; the desktop app opens on it next time.
      onNetSwitch($('#netpick'), toast);
      $('#keys')?.addEventListener('click', () => dispatchEvent(new KeyboardEvent('keydown', { key: '?' })));
      // The web wallet always uses the node behind its own website, so it has no node form.
      if ($('#nf')) onSubmit($('#nf'), 'Saving…', async () => {
        const f = $('#nf');
        state.settings = await host.saveSettings({ ...state.settings, ...(desktop && { node: f.node.value.trim() }), adapter: f.adapter.value });
        useAdapter(state.settings.adapter); setAutoLock(state.settings.autoLock);
        // Say what the node said, not only that the address was kept, and stay where the person is on the page.
        let answers = true; try { await node.status(); } catch { answers = false; }
        toast(answers ? 'Saved. The node answers.' : 'Saved, but this node isn’t answering. Check its address.', answers ? 'good' : 'bad');
        await show(); dispatchEvent(new Event('nodechange'));
      });
    },
    conn: () => showConn?.(), // the connection was lost or came back (app.js)
    // Each new block, and when the node comes back: the Connection box shows what the node says now.
    async live() {
      const links = document.querySelector('[id^="links-"]');
      if (links && links.id !== `links-${netHere().id}`) links.outerHTML = linksRow();
      await showConn?.();
    },
  };
}
