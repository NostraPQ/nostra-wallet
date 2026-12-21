// Desktop layer. make-desktop.mjs puts this file in place of the website's ui/js/idb.js (which is kept beside it as
// idb-web.js). The screens and host.js ask the same three questions as on the website: get, set and delete by key.
// In the desktop app the answers are files in the app's folder, through start.mjs:
//   wallets            wallets.json                    the list: names and public addresses only
//   vault:<id>         wallets/<id>/wallet.json        that wallet's locked file
//   data:<id>:<name>   wallets/<id>/<name>.json        its account names, address book, labels, last network
//   vault, data:<name> wallet.json, <name>.json        where an older desktop app kept its one wallet (moved in once)
// In website mode (start.mjs --web) the browser's own store is used, exactly as on wallet.nostra.sh.
import * as web from './idb-web.js';

const meta = document.querySelector('meta[name="nostra-mode"]');
const DESKTOP = meta?.content === 'desktop';
// The page itself holds no secret: anyone on this computer can load it. The app opens its window with a one-time
// sign-in code in the address (?launch=…), which this window swaps for the app's token once, at start. The token is
// kept for this window only (sessionStorage), so a reload stays signed in and nothing else learns it.
const SESSION = 'nostra-session';
const kept = { get: () => { try { return globalThis.sessionStorage?.getItem(SESSION) ?? ''; } catch { return ''; } }, set: t => { try { globalThis.sessionStorage?.setItem(SESSION, t); } catch { /* this window only */ } } };
let signing = null;
export function localToken() {
  if (!DESKTOP) return Promise.resolve('');
  return (signing ??= (async () => {
    const here = globalThis.location?.href ? new URL(globalThis.location.href) : null, code = here?.searchParams.get('launch') ?? '';
    if (code) { here.searchParams.delete('launch'); globalThis.history?.replaceState(null, '', here.pathname + here.search + here.hash); }
    if (!code) return kept.get();
    const r = await fetch('/local/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null);
    const token = r?.ok ? (await r.json().catch(() => ({}))).token ?? '' : '';
    kept.set(token);
    return token;
  })());
}
const SIGNED_OUT = 'This window isn’t signed in to the wallet app. Close it and open the wallet again from its icon.';

async function file(key, method = 'GET', value) {
  const put = method === 'PUT';
  const r = await fetch(`/local/kv/${encodeURIComponent(key)}`, { method, headers: { 'x-nostra-token': await localToken(), ...(put && { 'content-type': 'application/json' }) }, body: put ? JSON.stringify({ value }) : undefined });
  const answer = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(r.status === 403 ? SIGNED_OUT : answer?.error ?? 'The desktop app couldn’t save. Check that it’s still running.'); e.status = r.status; throw e; }
  return answer;
}

export const idbGet = DESKTOP ? async key => (await file(key))?.value ?? null : web.idbGet;
export const idbSet = DESKTOP ? (key, value) => file(key, 'PUT', value) : web.idbSet;
export const idbDel = DESKTOP ? key => file(key, 'DELETE') : web.idbDel;

// The desktop app has no terminal to stop it from, so the window tells it that it is still open, and says goodbye
// when it closes. The app then stops by itself (see start.mjs, --app).
if (DESKTOP && typeof addEventListener === 'function') { // a real window (the tests run this file without one)
  const say = async what => fetch(`/local/${what}`, { method: 'POST', headers: { 'x-nostra-token': await localToken() }, keepalive: true }).catch(() => {});
  say('alive'); setInterval(() => say('alive'), 5000);
  addEventListener('pagehide', () => say('bye'));
  addEventListener('pageshow', () => say('alive'));
}
// The website looks for files that fell off its list. The app's files are in folders the person can see, so it doesn't.
export const idbKeys = async () => [];
