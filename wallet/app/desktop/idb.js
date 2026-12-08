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
const TOKEN = meta?.dataset.token ?? '';

async function file(key, method = 'GET', value) {
  const put = method === 'PUT';
  const r = await fetch(`/local/kv/${encodeURIComponent(key)}`, { method, headers: { 'x-nostra-token': TOKEN, ...(put && { 'content-type': 'application/json' }) }, body: put ? JSON.stringify({ value }) : undefined });
  const answer = await r.json().catch(() => null);
  // The app was restarted, so this window's token is old: load the page again, once.
  if (r.status === 403 && !sessionStorage.getItem('nostra-reloaded')) { sessionStorage.setItem('nostra-reloaded', '1'); location.reload(); }
  if (!r.ok) { const e = new Error(answer?.error ?? 'The desktop app couldn’t save. Check that it’s still running.'); e.status = r.status; throw e; }
  return answer;
}

export const idbGet = DESKTOP ? async key => (await file(key))?.value ?? null : web.idbGet;
export const idbSet = DESKTOP ? (key, value) => file(key, 'PUT', value) : web.idbSet;
export const idbDel = DESKTOP ? key => file(key, 'DELETE') : web.idbDel;

// The desktop app has no terminal to stop it from, so the window tells it that it is still open, and says goodbye
// when it closes. The app then stops by itself (see start.mjs, --app).
if (DESKTOP && typeof addEventListener === 'function') { // a real window (the tests run this file without one)
  const say = what => fetch(`/local/${what}`, { method: 'POST', headers: { 'x-nostra-token': TOKEN }, keepalive: true }).catch(() => {});
  say('alive'); setInterval(() => say('alive'), 5000);
  addEventListener('pagehide', () => say('bye'));
  addEventListener('pageshow', () => say('alive'));
}
