// The security centre, in tabs: both keys and key change, the 24 words, the password and auto-lock, and the wallet file.
import { sha256 } from '../../../vendor/hashes/sha2.js';
import { fromHex, toHex } from '/chain/bytes.js';
import { KDF, MIN_PASSWORD, passwordProblem } from '../../../core/password.js';
import { $, copyBtn, download, esc, icon, kb, modal, onSubmit, toast } from '../dom.js';
import { ask, autoLockMinutes, lock, setAutoLock } from '../keys.js';
import { forgetFaucet, freshVault, go, here as netHere, host, isWatch, loading, me, needs, net, node, page, reopen, state, tabs, thisWallet } from '../state.js';
import { classify, SOURCES } from '../../../core/exposure.js';
import { WAITS } from '../../../core/recovery.js';
import { addressProblem, cut } from '../../../core/money.js';
import { watchOnly } from './wallet.js';

const print = hex => { const h = toHex(sha256(fromHex(hex))); return `${h.slice(0, 4)} ${h.slice(4, 8)} ${h.slice(8, 12)} ${h.slice(12, 16)}`; };
const TABS = [['keys', 'Keys'], ['backup', 'Backup'], ['exposed', 'Is my key exposed?'], ['recovery', 'Recovery'], ['lock', 'Password'], ['file', 'Wallet file']];
const VERDICT = { exposed: ['need', 'Exposed'], 'if-spent': ['wait', 'Exposed once it has spent'], safe: ['ok', 'Post-quantum'], unknown: ['', 'Not recognised'] };

export function security(tab = 'keys') {
  if (!TABS.some(t => t[0] === tab)) tab = 'keys';
  if (isWatch() && tab !== 'exposed') tab = 'exposed';
  const phrase = state.info?.kind === 'phrase', here = host.kind === 'desktop' ? 'computer' : 'browser';
  const head = `${page({ title: 'Security', art: 'murus', alt: 'An engraved wall: a keyhole gate held by two locks, between battlements and two towers', la: 'Custodia', sub: 'Two keys from two kinds of maths, one 24-word backup, and a password lock. Everything here stays on this device.', acts: `<button class="btn" id="locknow" type="button">${icon('lock')} Log out</button>` })}${tabs('security', TABS, tab)}`;
  const wireLock = () => { const b = $('#locknow'); if (b) b.onclick = () => lock(); };

  // "Is my key exposed?": reads the address itself now; the chain lookup is described, not called.
  if (tab === 'exposed') return {
    html: `${isWatch() ? page({ title: 'Security', art: 'murus', alt: 'An engraved wall: a keyhole gate held by two locks, between battlements and two towers', la: 'Custodia', sub: 'This wallet just watches an address, so it has no keys here. The exposure checker still works.' }) + tabs('security', [['exposed', 'Is my key exposed?']], tab) : head}<div class="deck">
      <form class="k-panel sheet s7" id="exf"><div class="sheet-h"><h3>${icon('eye')} Is my key exposed?</h3></div><div class="sheet-b">
        <p class="sub">Paste a Bitcoin or Ethereum address. A public key that’s visible on its chain is what a future quantum computer would attack. Until an address spends, just a hash of its key is public.</p>
        <label class="mt">Address<input name="a" class="mono" placeholder="bc1q…, bc1p…, 1…, 3… or 0x… (40 characters)" autocomplete="off" spellcheck="false" autocapitalize="none" required></label>
        <div class="row gap"><button class="btn main">Check</button></div>
        <div id="exout" aria-live="polite"></div></div></form>
      <div class="s5 xr">
        <h3>Where your address goes</h3><p class="sub">An address is public already. That’s all the checker asks for.</p>
        <ol class="xr-route">
          <li><i aria-hidden="true"></i><div><b>You paste an address</b><span class="xr-echo empty" id="xecho">Nothing pasted yet</span></div></li>
          <li><i aria-hidden="true"></i><div><b>Its type is read here, on this device</b><p>For a Taproot (bc1p) or Nostra address, the type alone gives the answer.</p></div></li>
          <li class="xr-gate"><img src="ui/art/porta.webp" decoding="async" alt="An engraved stone arch"><div>${needs('Not switched on')}<b>The way out is shut</b><p>Whether an address has ever spent needs the chain itself. The online lookup isn’t switched on yet, so nothing leaves this device.</p></div></li>
          <li class="xr-out"><i aria-hidden="true"></i><div><b>When it is, it would ask one of two public sources</b>
            <div class="xr-srcs"><div data-src="bitcoin"><span>Bitcoin</span><b>mempool.space</b><p>Asked ${esc(SOURCES.bitcoin.reads)}</p></div>
              <div data-src="ethereum"><span>Ethereum</span><b>publicnode.com</b><p>A public node, asked ${esc(SOURCES.ethereum.reads)}</p></div></div></div></li>
        </ol>
        <p class="xr-never">Never on this route: <b>your keys, your 24 words, your password.</b></p>
        <div class="xr-nostra"><h4>Nostra addresses</h4><p>Nostra keys are ML-DSA-65 and SLH-DSA-SHA2-128s, both post-quantum. A visible Nostra key doesn’t help a quantum computer.</p></div>
      </div></div>`,
    run() {
      wireLock();
      // The route on the right follows the field: the pasted address shows on it, and the source it wouldn't need fades.
      const route = () => {
        const a = $('#exf').a.value.trim(), r = classify(a), echo = $('#xecho');
        echo.textContent = a ? cut(a, 14, 8) : 'Nothing pasted yet'; echo.classList.toggle('empty', !a);
        const asks = r.verdict === 'if-spent' ? r.chain : '';
        document.querySelectorAll('.xr-srcs [data-src]').forEach(s => s.classList.toggle('off', !!a && r.verdict !== 'unknown' && s.dataset.src !== asks));
      };
      $('#exf').a.addEventListener('input', () => { route(); $('#exout').innerHTML = ''; }); // the last answer belongs to the last address
      $('#exf').onsubmit = e => {
        e.preventDefault(); route();
        const a = e.target.a.value.trim(), r = classify(a), [cls, word] = VERDICT[r.verdict];
        const src = SOURCES[r.chain];
        $('#exout').innerHTML = `<div class="verdict mt"><div class="row" style="gap:10px;align-items:center"><span class="tag ${cls}">${word}</span>${r.type ? `<b>${esc(r.type)}</b>` : ''}</div><p class="sub" style="margin-top:8px">${esc(r.why)}</p>
          ${r.verdict === 'if-spent' && src ? `<div class="note mt"><div><b>Has it spent?</b>That needs ${esc(src.name)}, which would be asked for ${esc(src.reads)}. The lookup isn’t switched on yet. <button class="btn sm" type="button" disabled>Look it up online</button> ${needs('Not switched on')}</div></div>` : ''}
          ${r.verdict === 'exposed' || r.verdict === 'if-spent' ? `<p class="hint">${r.verdict === 'if-spent' ? 'To cover both cases, move coins you’re keeping long-term to a fresh address that has never spent, and don’t reuse it.' : 'Move coins you’re keeping long-term to a fresh address that starts with bc1q, and don’t reuse it. A new bc1p address shows its key too.'}</p>` : ''}</div>`;
      };
    },
  };

  // Inheritance and recovery. Signed here; sending needs chain support.
  if (tab === 'recovery') return {
    html: `${head}<div class="deck">
      <form class="k-panel sheet s7" id="recf"><div class="sheet-h"><h3>${icon('shield')} Inheritance and recovery</h3>${needs()}</div><div class="sheet-b">
        <p class="sub">Name a backup address that can claim this account if it doesn’t move for a set time. Any payment you make resets the clock. The request is signed with both of your keys.</p>
        <label class="mt">Backup address<input name="b" class="mono" list="rcontacts" placeholder="0x… (64 characters after 0x)" autocomplete="off" spellcheck="false" autocapitalize="none" required></label>
        <datalist id="rcontacts">${state.book.map(c => `<option value="${esc(c.address)}">${esc(c.name)}</option>`).join('')}</datalist>
        <label>If this account doesn’t move for<select name="d">${WAITS.map(d => `<option value="${d}"${d === 365 ? ' selected' : ''}>${d < 365 ? `${d / 30} months` : `${d / 365} year${d > 365 ? 's' : ''}`}</option>`).join('')}</select></label>
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Prepare and sign</button></div>
        <div id="recout"></div></div></form>
      <div class="s5 stackv">
        <div class="note warn"><div><b>Needs chain support</b>Today’s chain has no recovery rule yet. You can prepare and check the signed request now; it can’t be sent until the chain adds it.</div></div>
        <div class="aside"><div class="sheet-b"><h3>How it would work</h3><ol class="sub plainlist" style="margin-top:6px"><li>You set a backup address and a waiting time, signed with both keys.</li><li>If the account doesn’t move for that long, the backup can claim it.</li><li>Any move by you resets the clock.</li></ol></div></div>
      </div></div>`,
    run() {
      wireLock();
      onSubmit($('#recf'), 'Signing with both keys…', async () => {
        $('#recout').innerHTML = ''; // the last result belongs to the last address
        const f = $('#recf'), b = f.b.value.trim(), problem = addressProblem(b); if (problem) throw new Error(problem);
        const at = node, shown = netHere().name; // after a switch the answer belongs to a screen that is gone
        const { nextNonce, generation } = await at.account(me());
        const r = await ask('recovery', { backup: b, days: Number(f.d.value), network: net().name, nonce: nextNonce, generation: Number(generation ?? 0), signer: me(), confirmed: shown });
        if (at !== node) return;
        $('#recout').innerHTML = `<dl class="kv mt"><div><dt>This account</dt><dd class="mono">${esc(cut(r.address, 12, 8))} ${copyBtn(r.address, 'Copy address')}</dd></div><div><dt>Backup</dt><dd class="mono">${esc(cut(r.backup, 12, 8))} ${copyBtn(r.backup, 'Copy address')}</dd></div><div><dt>Waiting time</dt><dd>${r.days} days</dd></div><div><dt>Signed by</dt><dd>Both keys: ${kb(r.latticeSignature.length / 2)} + ${kb(r.hashSignature.length / 2)}</dd></div></dl>
          <div class="row gap"><button class="btn main" type="button" disabled>Send the recovery rule</button>${needs()}</div>`;
        $('#recf .say').textContent = 'Signed here. Nothing was sent.';
      });
    },
  };

  if (tab === 'backup') return {
    html: `${head}<div class="deck">
      <div class="k-panel sheet s7"><div class="sheet-h"><h3>${icon('key')} 24-word backup</h3>${phrase ? '<span class="tag ok">Made with hashing alone</span>' : '<span class="tag wait">Older wallet, no words</span>'}</div><div class="sheet-b">
        ${phrase ? `<p class="sub">These words make both keys, using SHA-512 alone: no elliptic-curve maths and no HD paths. Anyone with them can take your coins.</p>
          <form id="showf" class="mt" style="max-width:380px"><label>Password<input type="password" name="p" autocomplete="current-password" required></label><p class="say" role="status"></p><div class="row gap"><button class="btn main">Show my words</button></div></form>
          <div id="words" hidden></div>
          <div class="divide"></div><h3 class="h-sm">${icon('check')} Check my backup</h3><p class="sub" style="margin-top:4px">Type three words from your paper. They’re checked here and never shown.</p>
          <form id="chk" class="mt"><div class="fgrid3" id="picks"></div><p class="say" role="status"></p><div class="row gap"><button class="btn" type="submit">Check these words</button><button class="btn ghost" type="button" id="others">Ask for other words</button></div></form>`
        : `<p class="sub">This wallet came from an older file that holds the keys but no words. To get a word backup, make a new wallet and send your coins to it.</p><div class="row gap"><a class="btn" href="#/security/file">Save the wallet file</a></div>`}
      </div></div>
      <div class="s5 stackv"><div class="note warn"><div><b>Keep them offline</b>Write them on paper, in order. Don’t photograph them or store them online. Nobody can give them back if they’re lost.</div></div>
        <div class="aside"><div class="sheet-b"><h3>One backup for every key</h3><p class="sub" style="margin-top:5px">If you change keys later, the new keys come from the same words, so this backup still covers them.</p></div></div></div>
    </div>`,
    run() {
      wireLock();
      if (!$('#showf')) return;
      const choose = () => {
        const all = [...Array(24).keys()], picks = [];
        while (picks.length < 3) picks.push(all.splice(crypto.getRandomValues(new Uint32Array(1))[0] % all.length, 1)[0]);
        picks.sort((x, y) => x - y);
        $('#picks').innerHTML = picks.map(i => `<label>Word ${i + 1}<input name="w${i}" data-i="${i}" class="notranslate" translate="no" autocomplete="off" spellcheck="false" autocapitalize="none" required></label>`).join('');
        $('#chk .say').textContent = '';
      };
      choose(); $('#others').onclick = choose;
      onSubmit($('#chk'), 'Checking…', async () => {
        const picks = Object.fromEntries([...$('#picks').querySelectorAll('input')].map(i => [i.dataset.i, i.value]));
        const { wrong } = await ask('checkWords', { picks });
        if (wrong.length) throw new Error(`${wrong.length > 1 ? 'Words' : 'Word'} ${wrong.map(i => i + 1).join(', ').replace(/, (\d+)$/, ' and $1')} ${wrong.length > 1 ? 'don’t' : 'doesn’t'} match. Check your paper, and the order.`);
        $('#chk').reset(); toast('All three match. Your backup is right.', 'good');
        $('#chk .say').textContent = 'All three match.'; $('#chk .say').className = 'say good';
      });
      onSubmit($('#showf'), 'Checking…', async () => {
        const { words } = await ask('phrase', { vault: await freshVault(), password: $('#showf').p.value });
        $('#showf').hidden = true; const box = $('#words'); box.hidden = false;
        box.innerHTML = `<ol class="words mt notranslate" translate="no">${words.map(w => `<li>${esc(w)}</li>`).join('')}</ol><div class="row gap"><button class="btn" id="hidew" type="button">Hide them</button><span class="hint" style="margin:0">They hide by themselves after 2 minutes.</span></div>`;
        let hide = 0; const button = $('#hidew'); // the timer is for these words only: it never presses the button of words shown again later
        button.onclick = () => { clearTimeout(hide); box.innerHTML = ''; box.hidden = true; $('#showf').hidden = false; $('#showf').reset(); };
        hide = setTimeout(() => { if (button.isConnected) button.click(); }, 120_000);
      });
    },
  };

  if (tab === 'lock') return {
    html: `${head}<div class="deck">
      <form class="k-panel sheet s7" id="pwf"><div class="sheet-h"><h3>${icon('lock')} Change password</h3></div><div class="sheet-b">
        <p class="sub">The wallet file is locked with scrypt (${(state.vault?.kdf?.N ?? KDF.N).toLocaleString('en-US')} rounds, ${Math.round(128 * (state.vault?.kdf?.N ?? KDF.N) * (state.vault?.kdf?.r ?? KDF.r) / (KDF.N * KDF.r))} MB of memory) and AES-256-GCM. ${(state.vault?.kdf?.N ?? KDF.N) < KDF.N ? 'That is lighter than this wallet’s own setting: change the password once and it is locked the current way.' : 'Each password guess takes about a second.'}</p>
        <div style="max-width:420px" class="mt"><label>Current password<input type="password" name="old" autocomplete="current-password" required></label>
        <label>New password<input type="password" name="p1" autocomplete="new-password" required minlength="${MIN_PASSWORD}"></label><label>New password again<input type="password" name="p2" autocomplete="new-password" required></label></div>
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Change password</button></div></div></form>
      <div class="k-panel sheet s5"><div class="sheet-h"><h3>${icon('clock')} Auto-lock</h3></div><div class="sheet-b">
        <p class="sub">The wallet locks itself after this long without a click or a key press. It also locks after a minute out of view, and when the computer sleeps. Locking wipes the keys from memory.</p>
        <label class="mt">Lock after<select id="auto">${[1, 5, 10, 15, 30, 60].map(m => `<option value="${m}"${m === autoLockMinutes() ? ' selected' : ''}>${m} minute${m > 1 ? 's' : ''}</option>`).join('')}</select></label>
        <p class="hint">Press <kbd>L</kbd> anywhere to lock at once.</p></div></div>
    </div>`,
    run() {
      wireLock();
      onSubmit($('#pwf'), 'Locking again…', async () => {
        const f = $('#pwf');
        if (f.p1.value !== f.p2.value) throw new Error('The two new passwords are different.');
        const p = passwordProblem(f.p1.value); if (p) throw new Error(p);
        if (f.p1.value === f.old.value) throw new Error('That is the password you have now. Choose a different one.');
        const was = await freshVault(); // another tab may have changed it already
        const { vault } = await ask('changePassword', { vault: was, password: f.old.value, newPassword: f.p1.value });
        await host.saveVault(vault, false, await ask('fileProof', { data: vault.data }), was); // refused if another tab changed it meanwhile
        state.vault = vault; f.reset();
        toast('Password changed. The wallet file is locked with the new one.', 'good');
      });
      $('#auto').onchange = async e => {
        const m = Number(e.target.value); setAutoLock(m);
        try { state.settings = await host.saveSettings({ ...state.settings, autoLock: m }); toast(`Locks after ${m} minute${m > 1 ? 's' : ''}.`, 'good'); }
        catch { toast(`Locks after ${m} minute${m > 1 ? 's' : ''} for this visit. This ${here} didn’t keep the choice.`, 'bad'); }
      };
    },
  };

  if (tab === 'file') return {
    html: `${head}<div class="deck">
      <div class="k-panel sheet s7"><div class="sheet-h"><h3>Wallet file</h3><span class="tag ok">Locked</span></div><div class="sheet-b">
        <p class="sub">Kept ${here === 'computer' ? 'on this computer' : 'in this browser'}, locked with your password. A copy works together with its password. The 24 words work without either.</p>
        <dl class="kv mt"><div><dt>Address</dt><dd class="mono">${esc(state.vault.address)} ${copyBtn(state.vault.address, 'Copy address')}</dd></div>${host.kind === 'desktop' ? `<div><dt>Saved in</dt><dd class="mono">${esc(state.hello?.data ?? '')}</dd></div>` : ''}<div><dt>Lock</dt><dd>scrypt + AES-256-GCM, bound to the address</dd></div></dl>
        <div class="row gap"><button class="btn" id="exp" type="button">Save a copy</button></div></div></div>
      <div class="k-panel sheet s5"><div class="sheet-h"><h3>Remove from this ${here}</h3></div><div class="sheet-b">
        <p class="sub">To use it again you’ll need the 24 words${phrase ? '' : ' or a copy of the wallet file and its password'}. ${host.kind === 'desktop' ? 'The file is moved aside in the app’s folder, not deleted.' : 'It is deleted from this browser.'}</p>
        <div class="row gap"><button class="btn danger" id="drop" type="button">Remove wallet…</button></div></div></div>
    </div>`,
    run() {
      wireLock();
      $('#exp').onclick = async () => { await freshVault(); download(`nostra-wallet-${state.vault.address.slice(-6)}.json`, JSON.stringify(state.vault, null, 2)); toast('Wallet file saved.', 'good'); };
      $('#drop').onclick = () => {
        if (document.querySelector('dialog[open]')) return; // one at a time
        // The check is a typed phrase: no words from the 24-word backup are asked for here. The red
        // button stays off until "Delete my account" is typed; letter case and extra spaces don't matter.
        const PHRASE = 'Delete my account', same = v => v.trim().replace(/\s+/g, ' ').toLowerCase() === PHRASE.toLowerCase();
        const d = modal({
          title: 'Remove this wallet?',
          body: `<p><b>${esc(thisWallet()?.name ?? 'This wallet')}</b> <span class="mono">${esc(cut(state.vault.address, 8, 6))}</span></p><p class="sub mt">${host.kind === 'desktop' ? 'Removing it takes this wallet’s keys out of the app on this computer' : 'Removing it deletes this wallet’s keys from this browser'}. The coins can only come back with ${phrase ? 'the 24 words or a saved wallet file' : 'a saved wallet file and its password'}.</p>${host.kind === 'desktop' ? '<p class="hint mt">Its locked file is moved aside in the app’s folder, not erased.</p>' : ''}
            <div class="row gap mt"><button class="btn" type="button" id="rm-save">Save a copy first</button></div>
            <label class="mt" for="rm-phrase">Type “<span class="notranslate" translate="no">${PHRASE}</span>” to remove it</label><input id="rm-phrase" class="notranslate" translate="no" autocomplete="off" spellcheck="false" autocapitalize="none" autocorrect="off" data-1p-ignore data-lpignore="true" placeholder="${PHRASE}">`,
          foot: '<p class="say" role="status"></p><button class="btn" type="button" data-no>Keep it</button><button class="btn danger main" type="button" data-yes disabled>Remove it</button>',
        });
        const yes = d.foot.querySelector('[data-yes]'), typed = d.el.querySelector('#rm-phrase');
        typed.addEventListener('input', () => { yes.disabled = !same(typed.value); });
        d.el.querySelector('#rm-save').onclick = () => { download(`nostra-wallet-${state.vault.address.slice(-6)}.json`, JSON.stringify(state.vault, null, 2)); toast('Wallet file saved. It opens with its password.', 'good'); };
        d.foot.querySelector('[data-no]').onclick = () => d.close();
        yes.onclick = async () => {
          if (!same(typed.value)) return;
          yes.disabled = true;
          if (host.miner) await host.miner.stop().catch(() => {});
          const mine = [state.vault.address, ...state.accounts.map(a => a.address)];
          try { await host.removeVault(state.vault); } catch (e) { const say = d.foot.querySelector('.say'); if (say) { say.textContent = /Nothing was removed/.test(e.message) ? e.message : `${e.message} Nothing was removed.`; say.className = 'say bad'; } yes.disabled = false; yes.textContent = 'Try again'; return; }
          d.close(); await reopen(); forgetFaucet(mine, !state.wallets.list.length); lock(); go(state.vault ? '#/overview' : '#/welcome'); // another wallet here opens, if there is one
          // The desktop app can keep a second copy of the same wallet, from the other network's folder: it is still listed.
          if (state.wallets.list.some(x => x.address === mine[0])) toast('Removed. A second copy of this wallet, kept for the other network, is still in the list.', 'good');
        };
      };
    },
  };

  // Keys: both public keys, key change, keys stored once.
  return {
    html: `${head}<div class="deck">
      <div class="s12"><div class="sigs" id="keys">${loading('Reading your public keys…')}</div>
        <p class="hint" style="margin-top:8px">Every payment carries both signatures, and nodes refuse it unless both check out. Open any payment in <a class="more" href="#/history">History</a> to see them.</p></div>
      <div class="k-panel sheet s7"><div class="sheet-h"><h3>${icon('key')} Change keys, keep the address</h3>${node.features.keyChange ? needs('Check only') : needs()}</div><div class="sheet-b">
        <p class="sub">If you think a key has leaked, swap both keys for new ones. Your address and balance stay the same, and the old keys stop working. The new keys come from the same 24 words.</p>
        ${state.active ? '<p class="note warn mt" style="display:block">Key changes work for Account I for now.</p>' : ''}
        <dl class="kv mt"><div><dt>Key generation</dt><dd><span id="gen">…</span> <span class="sub">on the ${esc(netHere().label.toLowerCase())} (0 means the original keys)</span></dd></div></dl>
        <div class="row gap"><button class="btn" id="prep" type="button" ${phrase ? '' : 'disabled'}>Prepare a key change</button></div>
        <p class="say" id="prepsay" role="status">${phrase ? (node.features.keyChange ? 'You can prepare and check the signed request here. Sending it from this wallet comes later. The terminal wallet can send a key change today.' : 'You can prepare and check the signed request now. Sending it needs chain support.') : 'Needs a wallet made from 24 words.'}</p><div id="change"></div></div></div>
      <div class="k-panel sheet s5"><div class="sheet-h"><h3>Keys stored once</h3>${node.features.keysOnce ? '<span class="tag ok">On</span>' : needs()}</div><div class="sheet-b">
        <p class="sub">${node.features.keysOnce ? 'Your first payment stores both public keys on the chain, about 2 KB. Later payments leave them out, so they cost less.' : 'Today every payment carries both public keys, about 2 KB. With chain support, your next payment would store them on the chain and later payments would leave them out.'} Until you pay, nobody sees your public keys at all: the address is just their fingerprint.</p></div></div>
    </div>`,
    async run() {
      wireLock();
      $('#prep').onclick = async () => {
        const at = node, shown = netHere().name;
        const b = $('#prep'); b.disabled = true; $('#prepsay').className = 'say'; $('#prepsay').innerHTML = '<span class="spin"></span> Making the next keys and signing with both current keys…';
        try {
          // This network's account: its count of key changes and whether it keeps the keys (both per network).
          const { nextNonce, generation, keysStored } = await at.account(me());
          const r = await ask('keyChange', { network: net().name, nonce: nextNonce, generation: Number(generation ?? 0), keysStored: Boolean(keysStored), height: Number(state.status?.height ?? 0), signer: me(), confirmed: shown });
          if (at !== node || !$('#change')) return;
          $('#prepsay').textContent = node.features.keyChange ? 'Signed here. Nothing was sent: this wallet can’t send a key change yet.' : 'Signed here. This node can’t accept key changes yet, so nothing was sent.';
          $('#change').innerHTML = `<dl class="kv mt"><div><dt>Keys</dt><dd>Generation ${r.from} → ${r.to}</dd></div><div><dt>New ML-DSA-65 key</dt><dd class="mono">${print(r.newLatticeKey)}</dd></div><div><dt>New SLH-DSA-SHA2-128s key</dt><dd class="mono">${print(r.newHashKey)}</dd></div><div><dt>Signed by</dt><dd>Both current keys: ${kb(r.latticeSignature.length / 2)} + ${kb(r.hashSignature.length / 2)}</dd></div></dl>
            <div class="row gap"><button class="btn main" type="button" disabled>Send the key change</button>${node.features.keyChange ? needs('Comes later') : needs()}</div>`;
        } catch (e) { if (at === node && $('#prepsay')) { $('#prepsay').textContent = e.message; $('#prepsay').className = 'say bad'; } }
        b.disabled = false;
      };
      const at = node; // the node this screen was drawn for
      try {
        // Key changes are counted by each network, so this network's own count says which keys are in use here.
        const generation = Number((await at.account(me())).generation ?? 0);
        const k = await ask('publicKeys', { generation });
        if (at !== node || !$('#gen')) return; // another network's screen by now: these aren't its keys
        $('#gen').textContent = String(generation);
        const card = (name, math, key, size) => `<div class="sig"><h4>${name} <span class="tag ok">Active</span></h4><p class="math">${math}</p><dl class="kv" style="margin-top:8px"><div><dt>Public key</dt><dd>${kb(key.length / 2)}</dd></div><div><dt>Fingerprint</dt><dd class="mono">${print(key)} ${copyBtn(print(key), 'Copy fingerprint')}</dd></div><div><dt>Signature size</dt><dd>${size}</dd></div></dl></div>`;
        $('#keys').innerHTML = card('ML-DSA-65', 'Lattice maths · FIPS 204', k.lattice, '3.3 KB') + card('SLH-DSA-SHA2-128s', 'Hash maths · FIPS 205', k.hash, '7.9 KB');
      } catch (e) { if (at === node && $('#keys')) $('#keys').innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
    },
  };
}
