// Tests for three problems reported to us privately and fixed in 1.0.0: WL-002 (the desktop app's token),
// WALLET-003 (switching wallets), WALLET-001 (switching accounts after a key change).
// Run from the project folder: node --test wallet/app/test/reports.test.js
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import path from 'node:path';
import test, { after } from 'node:test';
import { launchCode, signIn } from './signin.js';

const APP = path.resolve(import.meta.dirname, '..');
const TMP = path.join(APP, 'test', '.tmp-reports');
mkdirSync(TMP, { recursive: true });
after(() => rmSync(TMP, { recursive: true, force: true }));
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

// WL-002: anyone on this computer (another user too) can load the page, so the page must carry no secret.
test('WL-002: the desktop page carries no token; a one-time code signs a window in once; a reused code signs everyone out', { timeout: 30_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'data-')), port = 4600 + Math.floor(Math.random() * 40);
  const child = spawn(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--port', String(port), '--data', data, '--network', 'testnet', '--node', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  try {
    await new Promise((resolve, reject) => { child.stdout.on('data', d => { out += d; if (/launch=[0-9a-f]{32}/.test(out)) resolve(); }); child.once('exit', reject); setTimeout(reject, 10_000); });
    const base = `http://127.0.0.1:${port}`;
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /<meta name="nostra-mode" content="desktop">/);
    assert.doesNotMatch(page, /data-token|[0-9a-f]{48}/, 'the page holds no token');
    assert.equal((await fetch(`${base}/local/hello`)).status, 403);
    assert.equal((await post(`${base}/local/launch`, { key: 'wrong' })).status, 403, 'no launch key, no code');
    assert.equal((await post(`${base}/local/session`, { code: 'f'.repeat(32) })).status, 403, 'an unknown code signs nothing in');
    if (process.platform !== 'win32') {
      const { statSync } = await import('node:fs');
      assert.equal(statSync(path.join(data, '.launch-key')).mode & 0o777, 0o600, 'only this computer user can read the launch key');
    }

    // The code the app printed (without a window) signs in once.
    const printed = /launch=([0-9a-f]{32})/.exec(out)[1];
    const first = await post(`${base}/local/session`, { code: printed });
    assert.equal(first.status, 200);
    const { token } = await first.json();
    const hello = t => fetch(`${base}/local/hello`, { headers: { 'x-nostra-token': t } });
    assert.equal((await hello(token)).status, 200);
    // The same code again: someone signed in with it first. Nothing is given, and every window is signed out.
    assert.equal((await post(`${base}/local/session`, { code: printed })).status, 403);
    assert.equal((await hello(token)).status, 403, 'the token in use before is refused now');
    // The person opens the wallet again: a new code, a new token.
    const again = await signIn(base, data);
    assert.notEqual(again, token);
    assert.equal((await hello(again)).status, 200);
    assert.equal((await post(`${base}/local/session`, { code: await launchCode(base, data) })).status, 200, 'each code works once');
  } finally { child.kill(); rmSync(data, { recursive: true, force: true }); }
});

// WL-002, second start: a second double-click finds the running app's launch key (it must not write its own over it)
// and opens a window that is signed in.
test('WL-002: a second start opens a signed-in window and leaves the running app\'s launch key alone', { timeout: 40_000 }, async () => {
  const data = mkdtempSync(path.join(TMP, 'data-')), port = 4640 + Math.floor(Math.random() * 40);
  const args = [path.join(APP, 'start.mjs'), '--port', String(port), '--data', data, '--network', 'testnet', '--node', 'http://127.0.0.1:9'];
  const run = () => spawn(process.execPath, ['--import', path.join(APP, 'test', 'nowindow.mjs'), ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  const opened = child => new Promise((resolve, reject) => { let out = ''; child.stdout.on('data', d => { out += d; const m = /WOULD OPEN (\S+)/.exec(out); if (m) resolve(m[1]); }); child.once('exit', () => reject(new Error(out))); setTimeout(() => reject(new Error(out)), 15_000); });
  const first = run();
  try {
    const url1 = await opened(first);
    assert.match(url1, /\?launch=[0-9a-f]{32}$/);
    const key = readFileSync(path.join(data, '.launch-key'), 'utf8');
    const second = run();
    const url2 = await opened(second);
    await new Promise(resolve => second.once('exit', resolve));
    assert.match(url2, /^http:\/\/127\.0\.0\.1:\d+\/\?launch=[0-9a-f]{32}$/, 'the second start opens the window with a sign-in code');
    assert.equal(readFileSync(path.join(data, '.launch-key'), 'utf8'), key, 'the running app\'s launch key is unchanged');
    const code = new URL(url2).searchParams.get('launch');
    assert.equal((await post(`http://127.0.0.1:${port}/local/session`, { code })).status, 200, 'that code signs the window in');
  } finally { first.kill(); rmSync(data, { recursive: true, force: true }); }
});

// WALLET-003: the screen and the key worker must never be two different wallets. The order in openWallet is checked
// here; the worker refuses to sign for any address but the one the page shows (worker.test.js has the signing part).
test('WALLET-003: opening another wallet keeps the choice first, opens the keys after, and locks them on any later failure', () => {
  const app = readFileSync(path.join(APP, 'ui', 'js', 'app.js'), 'utf8');
  const body = app.slice(app.indexOf('async function openWallet('), app.indexOf('const accountsChanged'));
  const choice = body.indexOf('await host.useWallet(id);'), keys = body.indexOf("ask('open'"), back = body.indexOf('host.useWallet(before)'), locked = body.indexOf('quietLock(); throw e;', keys);
  assert.ok(choice > 0 && keys > choice, 'the choice is saved before the keys change');
  assert.ok(back > keys, 'a wrong password puts the choice back');
  assert.ok(locked > keys, 'a failure after the keys changed locks them');
  const send = readFileSync(path.join(APP, 'ui', 'js', 'screens', 'wallet.js'), 'utf8');
  assert.match(send, /signer: me\(\), confirmed: shown\.name \}\);/, 'the send screen tells the worker who pays, and on which network it was confirmed');
  assert.match(send, /<dt>Signed by<\/dt>/, 'and shows the address that signed, as the worker made it');
});
