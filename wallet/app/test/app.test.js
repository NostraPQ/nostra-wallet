// Tests for the desktop app's server and miner, against a real node on this computer.
// The node runs on the "instant" network from chain/, so blocks are found at once.
import { signIn } from './signin.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test, { after } from 'node:test';
import { startNode } from '../../../chain/node.js';
import { NETWORKS } from '../../../chain/rules.js';
import { createNode } from '../core/node.js';
import { Miner } from '../miner/engine.mjs';
import { describe } from '../miner/algorithms.mjs';

const APP = path.resolve(import.meta.dirname, '..');
const ADDRESS = `0x${'7e'.repeat(32)}`;
const TMP = path.join(APP, 'test', '.tmp'); // inside the project, removed after each test
mkdirSync(TMP, { recursive: true });
const tmpdir = () => TMP;
after(() => rmSync(TMP, { recursive: true, force: true }));

async function withNode(run) {
  const folder = mkdtempSync(path.join(tmpdir(), 'nostra-wallet-test-'));
  // Ports are picked at random; one already taken by another program on this computer is skipped.
  let api, node;
  for (let tries = 0; !node; tries++) {
    api = 4390 + Math.floor(Math.random() * 50);
    try { node = await startNode({ network: NETWORKS.instant, port: api - 80, api, folder, log: () => {}, peers: [], threads: 1 }); }
    catch (err) { if (err?.code !== 'EADDRINUSE' || tries >= 20) throw err; }
  }
  try { await run(api); } finally { await node.close(); rmSync(folder, { recursive: true, force: true }); }
}

test('the miner is pluggable: scrypt is the one method, and an unknown one is refused', () => {
  const list = describe();
  assert.deepEqual(list.map(a => a.id), ['scrypt']);
  assert.equal(list[0].ready, true);
  const miner = new Miner({ node: createNode({ base: 'http://127.0.0.1:1/api' }) });
  assert.throws(() => miner.start({ address: ADDRESS, threads: 1, algorithm: 'randomx' }), /Unknown mining method/);
  assert.throws(() => miner.start({ address: `0x${'7e'.repeat(20)}`, threads: 1 }), /0x and 64/);
});

test('the desktop miner finds blocks on a real node and the rewards go to the chosen address', { timeout: 60_000 }, async () => {
  await withNode(async api => {
    const node = createNode({ base: `http://127.0.0.1:${api}/api` });
    const miner = new Miner({ node });
    miner.start({ address: ADDRESS, threads: 1 });
    const until = Date.now() + 40_000;
    while (miner.snapshot().found.length < 2 && Date.now() < until) await new Promise(r => setTimeout(r, 200));
    const found = miner.snapshot().found;
    miner.stop();
    assert.ok(found.length >= 2, 'found at least two blocks');
    const account = await node.account(ADDRESS);
    assert.ok(account.mined.count >= 2);
    assert.equal(miner.snapshot().on, false);
  });
});

test('the desktop app serves only its own files, guards its local routes, and keeps the wallet file on disk', { timeout: 60_000 }, async () => {
  await withNode(async api => {
    const data = mkdtempSync(path.join(tmpdir(), 'nostra-wallet-data-'));
    const port = 4450 + Math.floor(Math.random() * 40);
    const app = spawn(process.execPath, [path.join(APP, 'start.mjs'), '--no-open', '--port', String(port), '--data', data, '--network', 'testnet', '--node', `http://127.0.0.1:${api}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await new Promise((resolve, reject) => { app.stdout.on('data', d => String(d).includes('http://') && resolve()); app.once('exit', reject); setTimeout(reject, 10_000); });
      const base = `http://127.0.0.1:${port}`;
      const page = await (await fetch(`${base}/`)).text();
      assert.doesNotMatch(page, /data-token/, 'the page carries no token: anyone on this computer can load it');
      const token = await signIn(base, data);
      assert.match(token, /^[0-9a-f]{48}$/);
      assert.equal((await fetch(`${base}/ui/style.css`)).status, 200);
      assert.equal((await fetch(`${base}/chain/payment.js`)).status, 200);
      for (const blocked of ['/chain/README.md', '/start.mjs', '/ui/../start.mjs', '/chain/data/x.js', '/vendor/hashes/LICENSE', '/clavis/README.md']) {
        assert.equal((await fetch(`${base}${blocked}`)).status, 404, blocked);
      }
      assert.equal((await fetch(`${base}/local/hello`)).status, 403, 'no token, no answer');
      assert.equal((await fetch(`${base}/local/hello`, { headers: { 'x-nostra-token': 'wrong' } })).status, 403);
      const status = await (await fetch(`${base}/api/status`)).json();
      assert.equal(status.network, 'nostra-instant', 'the app forwards /api to the node');
      const local = (p, method = 'GET', body) => fetch(`${base}/local/${p}`, { method, headers: { 'x-nostra-token': token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
      assert.equal(await (await local('vault')).json(), null);
      const vault = { type: 'nostra-wallet', version: 2, address: ADDRESS, data: 'aa', kdf: {}, cipher: {} };
      assert.equal((await local('vault', 'PUT', vault)).status, 200);
      assert.equal(JSON.parse(readFileSync(path.join(data, 'wallet.json'), 'utf8')).address, ADDRESS);
      assert.equal((await local('vault', 'PUT', { ...vault, address: `0x${'11'.repeat(32)}` })).status, 409, 'won’t replace another wallet by accident');
      assert.equal((await local('vault', 'PUT', { type: 'nope' })).status, 400);
      // A new password for the same wallet keeps no copy locked with the old password.
      writeFileSync(path.join(data, 'wallet.previous.json'), JSON.stringify(vault));
      assert.equal((await local('vault', 'PUT', { ...vault, data: 'bb' })).status, 200);
      assert.ok(!existsSync(path.join(data, 'wallet.previous.json')), 'no copy under the old password');
      assert.ok(!readdirSync(data).some(f => f.startsWith('replaced-wallet-')), 'nothing set aside for the same address');
      // Another wallet in its place (on purpose): the old file is kept under its own name.
      const other = `0x${'22'.repeat(32)}`;
      assert.equal((await local('vault', 'PUT', { ...vault, address: other, replace: true })).status, 200);
      const aside = readdirSync(data).filter(f => f.startsWith('replaced-wallet-'));
      assert.equal(aside.length, 1);
      assert.equal(JSON.parse(readFileSync(path.join(data, aside[0]), 'utf8')).address, ADDRESS, 'the old wallet is kept');
      assert.equal((await local('vault', 'PUT', { ...vault, replace: true })).status, 200); // and back again
      // Other websites can't use the node through the app.
      assert.equal((await fetch(`${base}/api/status`, { headers: { origin: 'https://evil.example' } })).status, 403);
      assert.equal((await fetch(`${base}/api/status`, { headers: { origin: base } })).status, 200);
      // Plain http only for a node on this computer.
      assert.equal((await local('settings', 'PUT', { node: 'http://203.0.113.5:4310' })).status, 400);
      assert.equal((await local('settings', 'PUT', { node: 'http://localhost:4310' })).status, 200);
      const s = await (await local('settings', 'PUT', { autoLock: 5, node: `http://127.0.0.1:${api}/api/` })).json();
      assert.equal(s.autoLock, 5);
      assert.equal(s.node, `http://127.0.0.1:${api}`);
      assert.equal((await local('settings', 'PUT', { node: 'ftp://x' })).status, 400);
      const removed = await (await local('vault', 'DELETE')).json();
      assert.equal(removed.removed, true);
      assert.match(removed.keptAs, /^removed-wallet-/, 'moved aside, not deleted');
      const foreign = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port, path: '/', headers: { host: 'evil.example' } }, r => { r.resume(); resolve(r.statusCode); }).on('error', reject));
      assert.equal(foreign, 403, 'other names for this computer are refused');
    } finally {
      app.kill();
      rmSync(data, { recursive: true, force: true });
    }
  });
});
