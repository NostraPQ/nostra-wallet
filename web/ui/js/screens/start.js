// Before the wallet is open: welcome, a new wallet, restoring from 24 words, an older file, and unlocking.
// The word list (and SHA-256 for its checksum) loads only on the screens that check typed words.
let W = null;
let LIST = null; // the 2,048 words a backup can hold
const wordTools = () => import('../../../core/backup-words.js').then(async m => { LIST ??= new Set((await import('../../../core/words.js')).WORDS); return (W = m); });
import { MIN_PASSWORD, passwordProblem } from '../../../core/password.js';
import { cut, readLink } from '../../../core/money.js';
import { $, $$, clearClipboard, copyText, download, esc, eyes, icon, modal, nf, onSubmit, popList, toast } from '../dom.js';
import { ask, isUnlocked, setUnlocked } from '../keys.js';
import { accountActs, freshVault, go, homeNetwork, host, loadData, ownNetwork, netName, netSwitch, node, onNetSwitch, reopen, shownAccounts, state, thisWallet } from '../state.js';
import { lock } from '../keys.js';
import { sigil } from '../sigil.js';
import { addressProblem } from '../../../core/money.js';
import { stage } from '../scene.js';
import { identicon } from '../scene.js';
let pwClear = 0; // empties the clipboard a while after the suggested password was copied

// Lands on Overview in place of the finished step, so Back never drops into a finished flow.
const land = () => (location.hash === '#/overview' ? go('#/overview') : location.replace('#/overview'));
const netLine = () => (state.online === false ? `${netName() || 'Network'} · offline` : state.status ? `${netName() || 'Network'} · block ${nf(state.status.height)} · connected` : 'Looking for the network…');
const TAG = () => (host.kind === 'desktop' ? 'Desktop wallet' : 'Web wallet');
const STRONG = 'abcdefghijkmnpqrstuvwxyz23456789';
const suggest = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => STRONG[b % 32]).join('').replace(/.{4}(?=.)/g, '$&-');

// A wallet made, restored or opened goes into the list next to the others. Restoring the open wallet's own words
// (after a forgotten password) puts the new file in its place; a watched address that gets its keys becomes the full wallet.
// Wipes the keys without drawing the screen again: the form, what was typed and the reason stay.
const hush = () => { state.quietLock = true; try { lock(); } finally { state.quietLock = false; } };
async function opened(result) {
  const sameOne = state.vault?.address === result.vault.address && state.vault?.type !== 'nostra-watch';
  const other = state.replacing && !sameOne && state.vault?.type !== 'nostra-watch' ? state.vault : null; // "Forgot the password?" with another wallet's words
  try {
    if (state.replacing && sameOne) {
      if (!await sureToReplace()) throw new Error('Nothing was changed. The saved wallet is as it was.');
      await host.saveVault(result.vault, true, await ask('fileProof', { data: result.vault.data }));
    }
    else await host.addWallet(result.vault);
  } catch (e) { hush(); throw e; } // the keys just made are wiped again
  state.wallets = await host.wallets();
  state.vault = result.vault; state.info = result;
  const added = state.adding; state.replacing = false; state.adding = false;
  await loadData();
  // The saved data may say another account was in use. The key worker starts on account I, so switch it to that
  // account (as unlocking does), or show account I: the name on screen and the keys that sign must be the same.
  if (state.active) {
    try { state.info = { ...state.info, ...(await ask('useAccount', { index: state.active })) }; } catch { state.active = 0; }
  }
  setUnlocked();
  land(); // the finished flow's step is replaced, so Back never returns into it
  if (added) toast(`${thisWallet()?.name ?? 'The new wallet'} is ready and open.`, 'good');
  if (other) keptOther(other, result.vault.address);
  keepStorage();
}
// A browser may clear a site's saved data when space runs low, unless the site's storage is marked as persistent.
// Ask once a wallet is made or restored; if the browser says no, suggest saving a copy of the wallet file.
async function keepStorage() {
  if (host.kind !== 'web' || !navigator.storage?.persist) return;
  try {
    if (await navigator.storage.persisted() || await navigator.storage.persist()) return;
  } catch { /* treated as a no */ }
  toast('This browser may clear saved data when space runs low. Save a copy of your wallet file: Security, then Wallet file.');
}
// The words typed after "Forgot the password?" are the saved wallet's own. Its file is written again with the new password,
// so the person is asked first; closing the question changes nothing. Gives true only for a press on the main button.
const ANSWER_IN = 120_000;
function sureToReplace() {
  return new Promise(done => {
    let yes = false, limit = 0;
    const close = () => d.close(); // no answer in two minutes, or Back: a no, and the keys just made are wiped
    const w = thisWallet(), name = w?.name ?? 'the saved wallet';
    const d = modal({
      title: `Set the new password for ${name}?`,
      body: `<p>These are the 24 words of <b>${esc(name)}</b>, <span class="mono">${esc(cut(state.vault.address, 10, 8))}</span>.</p>
        <p class="mt">It gets the new password, and the old password stops working. Its address, coins, accounts and notes stay as they are, on the mainnet and the testnet.</p>`,
      foot: '<button class="btn" type="button" data-no>Keep the old password</button><button class="btn main" type="button" data-yes>Set the new password</button>',
      onClose: () => { clearTimeout(limit); removeEventListener('hashchange', close); done(yes); },
    });
    d.foot.querySelector('[data-no]').onclick = () => d.close();
    d.foot.querySelector('[data-yes]').onclick = () => { yes = true; d.close(); };
    limit = setTimeout(close, ANSWER_IN); addEventListener('hashchange', close);
  });
}
// The words typed after "Forgot the password?" made a different wallet. Nothing was written over: say so plainly,
// and offer the saved wallet's locked file as a download too.
function keptOther(old, now) {
  const d = modal({
    title: 'These words made a different wallet',
    body: `<p>The wallet saved here is <span class="mono">${esc(cut(old.address, 10, 8))}</span>. Your words made <span class="mono">${esc(cut(now, 10, 8))}</span>, so they belong to another wallet.</p>
      <p class="mt">Nothing was replaced. ${host.multi ? `The saved wallet is still in this ${host.kind === 'desktop' ? 'computer' : 'browser'}’s wallet list, locked with its old password.` : 'The saved wallet’s file is kept, locked with its old password.'} You can also save a copy of its file now.</p>
      <p class="hint mt">If you meant to open the saved wallet, find the 24 words that belong to it.</p>`,
    foot: '<button class="btn" type="button" data-dl>Save the old wallet file</button><button class="btn main" type="button" data-ok>OK</button>',
  });
  d.foot.querySelector('[data-dl]').onclick = () => { download(`nostra-wallet-${old.address.slice(-6)}.json`, JSON.stringify(old, null, 2)); toast('Old wallet file saved.', 'good'); };
  d.foot.querySelector('[data-ok]').onclick = () => d.close();
}

const passwordFields = (label = 'Password') => `
  <label>${label}<input type="password" name="p1" autocomplete="new-password" required minlength="${MIN_PASSWORD}" aria-describedby="pwmin"></label>
  <p class="hint pwmin" id="pwmin">At least ${MIN_PASSWORD} characters. A few unrelated words work well.</p>
  <label>The same password again<input type="password" name="p2" autocomplete="new-password" required></label>
  <div class="row" style="margin-top:10px"><button type="button" class="more" data-suggest>Suggest a strong one</button></div>
  <div class="pwsug" data-sugline hidden><p class="hint">Save it in your password manager, or write it down. It can’t be shown again later.</p><button type="button" class="btn" data-copypw>${icon('copy')} <span>Copy password</span></button></div>`;
function wirePassword(form) {
  form.noValidate = true; // the app's own messages, not the browser's bubbles
  eyes(form); // fields drawn after the screen opened get their show/hide eye too
  const line = form.querySelector('[data-sugline]');
  form.querySelector('[data-suggest]').onclick = () => {
    const s = suggest(); for (const i of [form.p1, form.p2]) { i.type = 'text'; i.value = s; i.removeAttribute('aria-invalid'); }
    const say = form.querySelector('.say'); if (say) { say.textContent = ''; say.className = 'say'; } // an old "different" message no longer applies
    form.querySelectorAll('.pwf .eye').forEach(e => { e.setAttribute('aria-pressed', 'true'); e.setAttribute('aria-label', 'Hide password'); });
    line.hidden = false;
  };
  form.querySelector('[data-copypw]').onclick = async e => {
    const b = e.currentTarget;
    if (!(await copyText(form.p1.value))) { toast('Copying was blocked. Write the password down from the screen.'); return; }
    toast('Password copied. Paste it into your password manager. This page empties the clipboard in 2 minutes if your browser lets it.', 'good');
    clearClipboard(120);
    b.classList.add('copied'); b.innerHTML = `${icon('check')} <span>Copied</span>`;
    setTimeout(() => { if (b.isConnected) { b.classList.remove('copied'); b.innerHTML = `${icon('copy')} <span>Copy password</span>`; } }, 2500);
  };
  // typing a different password hides the line about the suggested one
  form.p1.addEventListener('input', () => { line.hidden = true; });
  return () => {
    if (form.p1.value !== form.p2.value) throw new Error('The two passwords are different.');
    const p = passwordProblem(form.p1.value); if (p) throw new Error(p);
    return form.p1.value;
  };
}

// The desktop app runs on one network at a time; with more than one open, the welcome screen names it and offers the
// others for the next start (each network keeps its own wallet files).
// The network this wallet is on, and the switch to another (state.js: netSwitch).
const netChoiceLine = () => `<div class="netrow"><span class="sub fine">Network</span>${netSwitch('netline')}</div>`;

export function welcome() {
  const back = state.adding && state.vault ? thisWallet() : null;
  return {
    bare: true,
    // Start the key worker once the screen is up and the page is quiet, so a new wallet's words appear at once.
    // On a slow link it waits for the page (and its pictures) to finish loading first, so it never competes with them.
    run() {
      onNetSwitch($('#netline'), toast);
      const warm = () => setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => ask('ready').catch(() => {})), 1200); if (document.readyState === 'complete') warm(); else addEventListener('load', warm, { once: true }); },
    html: stage({ art: 'forum', alt: 'An engraved Roman forum with the Nostra N', tag: TAG(), site: true, la: back ? 'Arca nova' : 'Salve', en: back ? 'Add another wallet' : `The post-quantum wallet, ${host.kind === 'desktop' ? 'on this computer' : 'in this browser'}`,
      lead: back ? `It sits next to your other wallets ${host.kind === 'desktop' ? 'on this computer' : 'in this browser'}, with its own 24 words and its own password.` : 'Every payment carries two signatures, <span style="white-space:nowrap">ML-DSA-65</span> and <span style="white-space:nowrap">SLH-DSA</span>. Your keys never leave this device.',
      // Adding next to an open wallet: the four ways in, as tiles, inside the app.
      body: back ? `<p class="sub fine addback"><a class="more" href="#/back">${icon('back')} Back to ${esc(back.name)}</a></p><nav class="addways" aria-label="Ways to add a wallet">${[
        ['create', 'plus', 'Make a new wallet', 'New 24 words and a password'], ['restore', 'key', 'Restore from 24 words', 'Bring back a wallet you already have'],
        ['import', 'doc', 'Open a wallet file', 'A copy saved from a Nostra wallet'], ['watch', 'eye', 'Watch an address', 'Follow it, with no keys here'],
      ].map(([h, i, t, s], n) => `<a class="addway${n ? '' : ' main'}" href="#/${h}" aria-label="${t}. ${s}."><i aria-hidden="true">${icon(i)}</i><b>${t}</b><span>${s}</span></a>`).join('')}</nav>` : '<div class="acts"><a class="btn main" href="#/create">Make a new wallet</a><a class="btn" href="#/restore">Restore from 24 words</a></div><p class="sub fine">Have a wallet file? <a class="more" href="#/import">Open it here</a>. Want to just follow an address? <a class="more" href="#/watch">Watch it</a>, with no keys here.</p><p class="sub fine">New to Nostra? <a class="more" href="https://nostra.sh" rel="noopener">Read about it on nostra.sh</a>.</p>' + netChoiceLine(),
      foot: `<div><h3>Two signatures</h3><p>ML-DSA-65 (lattice maths) and SLH-DSA-SHA2-128s (hash maths) sign every payment. Breaking one isn’t enough.</p></div>
        <div><h3>24 words</h3><p>One list of words brings back both keys. They’re made with hashing alone.</p></div>
        <div><h3>Locked with your password</h3><p>The wallet file is locked with scrypt and AES-256, and locks itself when you step away.</p></div>` }),
  };
}

// New wallet: show the words, check three of them, then choose a password.
// The words are made at once (random bytes from crypto.getRandomValues, inside the key worker); the slow key work
// runs in the worker in the background while they are written down. The words live only in this screen: never in
// storage, the address bar or the console, hidden until asked for, and wiped from the page and memory on leaving.
const STEPS = ['Words', 'Check', 'Password'];
// "Copy the 24 words" is there for people who keep them in their own safe place; paper stays the advice. Other apps
// can read the clipboard, so it is emptied after 60 seconds where the browser allows it.

export function create() {
  let words = [], step = 0, picks = [], shown = false, prep = null, keysReady = false, done = false;
  const plates = fill => `<ol class="words plates notranslate" id="words" translate="no">${Array.from({ length: 24 }, (_, i) => `<li>${fill(i)}</li>`).join('')}</ol>`;
  const mask = '<span class="mask" aria-hidden="true"></span>';
  const progress = () => `<ol class="flowsteps" aria-label="Step ${step + 1} of 3">${STEPS.map((t, i) => `<li class="${i < step ? 'done' : i === step ? 'on' : ''}"${i === step ? ' aria-current="step"' : ''}><b>${i < step ? '✓' : i + 1}</b>${t}</li>`).join('')}</ol>`;
  const keyLine = () => `<p class="sub fine keystate${keysReady ? ' ok' : ''}" role="status">${keysReady ? `${icon('check')} Your keys are ready.` : '<span class="spin"></span> Making your keys in the background…'}</p>`;
  const wipeWords = () => { words.fill(''); words = []; const w = $('#words'); if (w) w.innerHTML = ''; };
  let shownStep = -1;
  const view = () => {
    const box = $('#flow');
    if (!box) return;
    box.closest('.stage')?.classList.add('flowing'); // the intro shrinks once the steps start, so a step fits the card
    if (step === 0) {
      box.innerHTML = `${progress()}<div class="step"><div class="top"><h2>Your 24 words</h2>${shown ? '<button class="more" id="hide" type="button">Hide words</button>' : ''}</div>
        <p class="sub paperline">${icon('doc')} Write them on paper, in this order. Don’t photograph them or keep them online.</p>
        <div class="wordsbox${shown ? '' : ' veiled'}">${plates(i => (shown ? `<span>${esc(words[i])}</span>` : mask))}
          ${shown ? '' : `<button class="btn main reveal" type="button" id="show">${icon('eye')} Show words</button>`}</div>
        ${shown ? `<div class="copywords"><button class="btn sm" type="button" id="copyw">${icon('copy')} Copy the 24 words</button><p class="sub fine">Paste them only into your own safe place, never into a chat, an email or a website. This page empties the clipboard after 60 seconds if your browser lets it, so clear it yourself too.</p></div>` : ''}
        <p class="sub fine warnline">Anyone with these words owns the wallet. Nobody can give them back if they’re lost. Use them for Nostra only, never in another coin’s wallet.</p>
        <label class="check" style="margin-top:18px"><input type="checkbox" id="wrote" aria-label="I’ve written all 24 words on paper, in order."> I’ve written all 24 words on paper, in order.</label>
        <div class="row gap"><button class="btn main" id="next" disabled>Next</button><a class="btn" href="#/welcome">Cancel</a></div></div>`;
      $('#show')?.addEventListener('click', () => { shown = true; view(); $('#hide')?.focus(); });
      $('#hide')?.addEventListener('click', () => { shown = false; view(); $('#show')?.focus(); });
      $('#copyw')?.addEventListener('click', async () => {
        if (!(await copyText(words.join(' ')))) return toast('This browser blocked copying. Write the words on paper instead.', 'bad');
        toast('Copied. Paste them, then clear the clipboard.', 'good');
        clearClipboard(60);
      });
      $('#wrote').onchange = e => { $('#next').disabled = !e.target.checked; };
      $('#next').onclick = () => {
        step = 1; shown = false;
        const all = [...words.keys()]; picks = [];
        while (picks.length < 3) picks.push(all.splice(crypto.getRandomValues(new Uint32Array(1))[0] % all.length, 1)[0]);
        picks.sort((x, y) => x - y); view();
      };
    } else if (step === 1) {
      box.innerHTML = `${progress()}<div class="step"><h2>Check three words</h2><p class="sub" style="margin:8px 0 4px">Type words ${picks[0] + 1}, ${picks[1] + 1} and ${picks[2] + 1} from your paper, in their places.</p>
        <form id="f" autocomplete="off">${plates(i => (picks.includes(i) ? `<input name="w${i}" aria-label="Word ${i + 1}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-1p-ignore data-lpignore="true" required>` : mask))}
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Check</button><button type="button" class="btn" id="back">See the words again</button></div></form>${keyLine()}</div>`;
      for (const i of picks) $('#words').children[i].classList.add('ask');
      $('#f')[`w${picks[0]}`].focus({ preventScroll: true });
      $('#back').onclick = () => { step = 0; view(); };
      onSubmit($('#f'), 'Checking…', async () => {
        const { normalisePhrase } = await wordTools();
        const wrong = picks.filter(i => normalisePhrase($('#f')[`w${i}`].value)[0] !== words[i]);
        for (const i of picks) $('#words').children[i].classList.toggle('bad', wrong.includes(i));
        if (wrong.length) throw new Error(`${wrong.length > 1 ? 'Words' : 'Word'} ${wrong.map(i => i + 1).join(', ').replace(/, (\d+)$/, ' and $1')} ${wrong.length > 1 ? 'aren’t' : 'isn’t'} right. Check your paper.`);
        wipeWords(); step = 2; view();
      });
    } else {
      box.innerHTML = `${progress()}<div class="step"><h2>Choose a password</h2><p class="sub" style="margin:8px 0 18px">It locks the wallet on this ${host.kind === 'desktop' ? 'computer' : 'browser'}. The 24 words still work without it.</p>
        <form id="f">${passwordFields()}<p class="say" role="status"></p><div class="row gap"><button class="btn main">Make my wallet</button></div></form>${keyLine()}</div>`;
      const read = wirePassword($('#f'));
      onSubmit($('#f'), 'Locking your wallet…', async () => { const password = read(); await prep; const made = await ask('create', { password, network: homeNetwork() }); done = true; await opened(made); });
    }
    // a new step: move focus to its heading, so screen readers and keyboards start at the top of it
    if (step !== shownStep) { if (shownStep >= 0 || step > 0) { const h = box.querySelector('.step h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'nearest' }); } } shownStep = step; }
  };
  return {
    bare: true,
    html: stage({ art: 'sunken-key', alt: 'An engraved key under water, lit from above', tag: TAG(), la: 'Clavis nova', en: 'A new wallet, made from 24 words.', lead: 'The words make both of your keys. They are the one backup, so keep them offline and out of sight.',
      body: '<div id="flow"><p class="sub"><span class="spin"></span> Making 24 words…</p></div>' }),
    async run(onEnd) {
      onEnd(() => { wipeWords(); const f = $('#flow'); if (f) f.innerHTML = ''; if (!done) ask('forget').catch(() => {}); });
      ({ words } = await ask('newPhrase'));
      wordTools().catch(() => {}); // ready for the check step
      view();
      prep = ask('prepare').then(() => { keysReady = true; $$('.keystate').forEach(p => { p.outerHTML = keyLine(); }); }, () => {});
    },
  };
}

export function restore() {
  return {
    bare: true,
    html: stage({ art: 'sundial', alt: 'An engraved sundial with a keyhole', tag: TAG(), la: 'Restitutio', en: 'Bring back a wallet from its 24 words.', lead: `Type them in order, separated by spaces. Four letters of each word are enough.${state.replacing ? ' <b>If they are the saved wallet’s words, it gets the new password. Other words add another wallet, and nothing is deleted.</b>' : ''}`,
      body: `<form id="f">
        <label>Your 24 words<textarea name="phrase" rows="4" class="notranslate" translate="no" autocomplete="off" spellcheck="false" autocapitalize="none" required></textarea></label>
        <p class="sub" id="count" style="margin-top:6px">0 of 24 words</p>
        <p class="sub fine" style="margin-top:6px">Only words that a Nostra wallet made belong here. Don’t type the words of a Bitcoin or Ethereum wallet.</p>
        <p class="sub fine" style="margin-top:6px">Type your words only here, in your own wallet. Nobody from Nostra ever asks for them.</p>
        <details style="margin-top:14px"><summary class="more">Changed your keys before?</summary><label style="margin-top:12px">Key changes made with this wallet<input type="number" name="generation" min="0" max="999" value="0"></label><p class="sub" style="margin-top:6px">Leave this at 0 unless you changed this wallet’s keys, for example with the terminal wallet.</p></details>
        <div style="margin-top:22px">${passwordFields(`A password for this ${host.kind === 'desktop' ? 'computer' : 'browser'}`)}</div>
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Restore my wallet</button><a class="btn" href="#/welcome">Cancel</a></div></form>` }),
    run(onEnd) {
      // Left while the keys are being made (Cancel, Back, another screen): the new keys take the open wallet's place in memory, so
      // everything there is wiped at once, and the person is told. After the next screen is drawn, not in the middle of it.
      let making = false, left = false; // `left`: this page is gone, so nothing starts any more
      onEnd?.(() => {
        left = true; if (!making) return; making = false; const had = isUnlocked();
        setTimeout(() => { lock(); if (had) toast('Restoring was cancelled, and nothing was added. Your wallet is locked: unlock it to go on.'); });
      });
      const f = $('#f'), read = wirePassword(f);
      wordTools().then(() => f.phrase.oninput?.()).catch(() => {});
      f.phrase.oninput = () => {
        if (!W) return; // the word list is still loading; this runs again when it arrives
        const words = W.normalisePhrase(f.phrase.value), n = words.length;
        const done = /\s$/.test(f.phrase.value) ? words : words.slice(0, -1); // the last word may still be on its way
        const odd = LIST ? done.findIndex(w => !LIST.has(w)) : -1;
        const problem = n === 24 ? W.checkPhrase(f.phrase.value) : n > 24 ? `${n} words: a backup has 24. Look for one typed twice.` : odd >= 0 ? `Word ${odd + 1} (“${done[odd].slice(0, 12)}”) isn’t on the word list. Check its spelling.` : '';
        $('#count').textContent = problem || (n === 24 ? '24 of 24 words. They check out.' : `${n} of 24 words`);
        $('#count').className = problem ? 'sub bad' : 'sub';
      };
      onSubmit(f, 'Making both keys…', async () => {
        const { checkPhrase } = await wordTools();
        if (left) return;
        const problem = checkPhrase(f.phrase.value); if (problem) throw new Error(problem);
        const generation = Number(f.generation.value || 0);
        if (!Number.isInteger(generation) || generation < 0 || generation > 999) { f.generation.closest('details').open = true; throw new Error('Key changes is a whole number from 0 to 999. Leave it at 0 if you never changed keys.'); }
        const password = read(); making = true;
        const result = await ask('restore', { phrase: f.phrase.value, password, generation, network: homeNetwork() }).catch(e => { making = false; throw e; });
        // The key generation must be the one the chain has, or the keys made here can't sign for this address.
        // If the node can't be asked, the number typed is used as it is.
        const onChain = await node.account(result.address).then(a => Number(a?.generation ?? 0), () => null);
        if (left) return; // Cancel was pressed meanwhile (see the top of run)
        if (onChain !== null && onChain !== generation) {
          making = false; hush(); // the keys just made are wiped
          f.generation.value = String(onChain); f.generation.closest('details').open = true;
          throw new Error(`The chain says this wallet has made ${onChain} key change${onChain === 1 ? '' : 's'}, not ${generation}. That number is filled in now. Press Restore again.`);
        }
        making = false; await opened(result);
        f.phrase.value = '';
        // A restored wallet shows every account that was ever used: "Find used accounts" runs on its own, quietly.
        accountActs.find?.().then(found => { if (found.length) toast(`Found ${found.join(', ')} too. ${found.length > 1 ? 'They’re' : 'It’s'} on your account list.`, 'good'); }, () => {});
      });
    },
  };
}

export function importOld() {
  return {
    bare: true,
    html: stage({ art: 'denar', alt: 'An engraved coin with the Nostra N', tag: TAG(), la: 'Tabula vetus', en: 'Open a wallet file.', lead: 'A copy saved from this wallet opens with its own password. Files from the earlier web wallet hold the two keys but no 24 words: you can use the coins, but to get a word backup, make a new wallet and send them across.',
      body: `<form id="f">
        <label>Wallet file<input type="file" name="file" accept=".json,application/json" required style="margin-top:10px"></label>
        <label>Its password<input type="password" name="old" autocomplete="current-password" required></label>
        <div id="freshpw" hidden><label>A new password for it<input type="password" name="fresh" autocomplete="new-password"></label><label>The same password again<input type="password" name="fresh2" autocomplete="new-password"></label></div>
        <p class="sub" style="margin-top:12px">It stays locked with scrypt and AES-256, with the same password.</p>
        <p class="sub fine" style="margin-top:6px">A file without 24 words works only on the network you open it on. You are on the ${esc(ownNetwork().label.toLowerCase())}.</p>
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Open it</button><a class="btn" href="#/welcome">Cancel</a></div></form>` }),
    run() {
      onSubmit($('#f'), 'Opening…', async () => {
        const f = $('#f'); let backup;
        if (f.file.files[0]?.size > 200_000) throw new Error('This file is too big to be a Nostra wallet file.');
        try { backup = JSON.parse(await f.file.files[0].text()); backup = backup?.backup ?? backup; } catch { throw new Error('This isn’t a Nostra wallet file.'); }
        if (backup?.type === 'nostra-watch') throw new Error(`This file holds only a watched address, no keys. Use “Watch it” on the first page and paste ${backup.address}.`);
        if (backup?.kind === 'nostra-contacts') throw new Error('This is a contacts file. Open your wallet first, then import it under Send, Address book.');
        if (!backup || typeof backup !== 'object' || Array.isArray(backup) || !(backup.type || backup.kdf || backup.data)) throw new Error('This isn’t a Nostra wallet file.');
        // A file saved by this wallet ("Save a copy") is already locked the current way: open it with its password,
        // as unlocking does, and keep it exactly as it is. Only a file with lighter lock settings is locked again.
        if (backup?.type === 'nostra-wallet') {
          const { vault: again, ...opened1 } = await ask('open', { vault: backup, password: f.old.value, reseal: true });
          return opened({ ...opened1, vault: again ?? backup });
        }
        const again = $('#freshpw');
        if (!again.hidden && f.fresh.value !== f.fresh2.value) throw new Error('The two new passwords are different.');
        try { await opened(await ask('importOld', { backup, password: f.old.value, network: homeNetwork(), ...(!again.hidden && f.fresh.value && { newPassword: f.fresh.value }) })); }
        catch (e) { if (/Choose a new one below/.test(e.message)) { again.hidden = false; f.fresh.focus(); } throw e; }
      });
    },
  };
}

// Watch-only: follow an address's balance and payments with no keys on this device. Nothing here can spend.
export function watch() {
  return {
    bare: true,
    html: stage({ art: 'janus', alt: 'An engraved Janus head, looking both ways', tag: TAG(), la: 'Specula', en: 'Watch an address, with no keys here.', lead: 'See its balance, payments and mining. Nothing on this device can spend from it, so it suits a shared or less trusted computer.',
      body: `<form id="f"><label>Address to watch<input name="a" class="mono" placeholder="0x… (64 characters after 0x)" autocomplete="off" spellcheck="false" autocapitalize="none" required></label>
        <p class="say" role="status"></p><div class="row gap"><button class="btn main">Watch it</button><a class="btn" href="#/welcome">Cancel</a></div></form>
        <p class="sub fine" style="margin-top:18px">To spend later, restore the wallet from its 24 words. That replaces the watched address.</p>` }),
    run() {
      onSubmit($('#f'), 'Saving…', async () => {
        const raw = $('#f').a.value.trim(), a = readLink(raw)?.address ?? raw, problem = addressProblem(a); if (problem) throw new Error(problem);
        const vault = { type: 'nostra-watch', version: 1, address: a, network: ownNetwork().name, made: Date.now() }; // the network's name is for older versions: this one doesn't use it
        await host.addWallet(vault);
        // the open wallet logs out first, quietly: only the watched address is open after this
        if (isUnlocked()) { state.quietLock = true; try { lock(); } finally { state.quietLock = false; } }
        const added = state.adding;
        state.wallets = await host.wallets(); state.adding = false;
        state.vault = vault; state.info = null; await loadData();
        land();
        if (added) toast(`${thisWallet()?.name ?? 'The watched address'} is open. Watch only.`, 'good');
      });
    },
  };
}

// Unlock's one control: the wallet whose password is asked (picture, name, short address). With more than one wallet
// saved it opens a Nostra list of them, with "Add a wallet" as the last quiet row; with one it is a plain label.
// Accounts aren't chosen here: the wallet opens on the account used last, and accounts switch inside the app.
const many = () => host.multi && state.wallets.list.length > 1;
// A name for the browser's password manager to file this wallet's password under. Without one, iPhone Safari stops
// after every unlock to ask for a "user name". Nobody sees or types in it.
const who = () => { const w = thisWallet(), a = w?.address ?? state.vault.address; return `<input type="text" name="username" autocomplete="username" value="${esc(`${w?.name ?? 'Nostra wallet'} ${cut(a, 8, 6)}`)}" readonly tabindex="-1" aria-hidden="true" style="position:absolute;width:1px;height:1px;margin:0;padding:0;border:0;opacity:0;pointer-events:none">`; };
function chip() {
  const w = thisWallet(), a = w?.address ?? state.vault.address, name = w?.name ?? 'Your wallet';
  const inner = `${sigil(a, 32)}<span class="chiptx"><b class="chipname">${esc(name)}</b><span class="mono" title="${esc(a)}">${esc(cut(a, 8, 6))}</span></span>`;
  return many()
    ? `<button class="acct-chip pick" id="chip" type="button" aria-haspopup="listbox" aria-expanded="false" aria-label="Wallet to open: ${esc(name)}. Change">${inner}${icon('down')}</button>`
    : `<div class="acct-chip">${inner}</div>`;
}
function chipList(btn) {
  const items = state.wallets.list.map(w => ({ value: w.id, label: w.name, html: `${sigil(w.address, 28)}<span class="dd-w"><b>${esc(w.name)}</b><small>${w.kind === 'watch' ? 'Watch only' : esc(cut(w.address, 6, 4))}</small></span>` }));
  items.push({ value: '+add', label: 'Add a wallet', quiet: true, html: `<span class="dd-plus">${icon('plus')}</span><span class="dd-w"><b>Add a wallet</b></span>` });
  popList(btn, { items, value: state.wallets.current, label: 'Saved wallets', cls: 'wallets', onPick: async id => {
    if (id === '+add') { go('#/add'); return; }
    if (id === state.wallets.current) return;
    try {
      const after = state.after, w = state.wallets.list.find(x => x.id === id);
      await host.useWallet(id); await reopen(); state.after = after;
      // a watched address has no password: it opens at once
      if (w?.kind === 'watch') { location.replace(after && after !== '#/unlock' ? after : '#/overview'); return; }
      const old = $('#chip'); old.outerHTML = chip(); bindChip();
      $('#f [name=username]')?.replaceWith(document.createRange().createContextualFragment(who())); // the password manager's name for it follows
      const f = $('#f'); f.p.value = ''; f.querySelector('.say').textContent = ''; f.p.focus();
    } catch (err) { toast(err.message, 'bad'); }
  } });
}
function bindChip() { const b = $('#chip'); if (b) b.onclick = () => chipList(b); }

export function unlock() {
  const a = state.vault.address;
  state.replacing = false;
  return {
    bare: true,
    html: stage({ art: 'temple-hi', close: true, gear: true, alt: 'An engraved temple with two locks on its door', tag: TAG(), la: 'Salve iterum',
      meta: `<span id="netmeta"><i class="dot"></i>${netLine()}</span><span>ML-DSA-65 + SLH-DSA-SHA2-128s</span>`, en: 'Welcome back.',
      body: `${chip()}<form id="f">${who()}<label for="pw">Password</label><input id="pw" type="password" name="p" autocomplete="current-password" required autofocus enterkeyhint="go"><p class="say" role="status"></p><div class="row gap"><button class="btn main">Unlock</button><a class="btn to-settings" href="#/settings">Settings</a></div></form>
        <p class="sub fine forgot">Forgot the password? <button class="more" id="other" type="button">Restore from your 24 words</button></p>${host.kind === 'web' ? netChoiceLine() : ''}` }),
    run(onEnd) {
      // The node is asked every few seconds even while locked; this keeps the quiet status row current.
      const t = setInterval(() => { const n = $('#netmeta'); if (n) { n.lastChild.textContent = netLine(); n.classList.toggle('off', !state.online); } }, 1500);
      onEnd?.(() => clearInterval(t));
      onSubmit($('#f'), 'Unlocking…', async () => {
        const vault = await freshVault(); // another tab may have changed its password
        let info;
        try { info = await ask('open', { vault, password: $('#f').p.value, account: state.active, seen: state.seen }); }
        catch (e) { $('#f')?.p.select(); throw e; } // a wrong password is selected, ready to type over
        // Another wallet was picked in the list while this one opened: its keys never stand under the other one's name.
        if (state.vault?.address !== vault.address) { lock(); throw new Error('Another wallet was picked meanwhile. Type its password.'); }
        state.info = info;
        state.active = state.info.account ?? 0;
        setUnlocked();
        go(state.after && state.after !== '#/unlock' ? state.after : '#/overview');
      });
      $('#other').onclick = () => { state.replacing = true; go('#/restore'); };
      bindChip(); onNetSwitch($('#netline'), toast);
      // Phones: when the keyboard opens, keep the Unlock button in view.
      $('#pw').addEventListener('focus', () => setTimeout(() => $('#f .btn.main')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 350));
    },
  };
}
