// Tests for the wallet's own logic. Run from the project folder: node --test wallet/app/test/
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { decodePayment, keysAddress, signPayment, checkSignatures } from '../../../chain/payment.js';
import { fromHex } from '../../../chain/bytes.js';
import { WORDS } from '../core/words.js';
import { addressFor, checkPhrase, entropyToPhrase, keysFor, normalisePhrase, phraseToEntropy, seedsFor } from '../core/phrase.js';
import { lockVault, openVault, readVault, passwordProblem } from '../core/vault.js';
import { addressProblem, coins, paymentLink, readLink, toUnits } from '../core/money.js';
import { byDay, feeSeries, spendable, totals } from '../core/history.js';
import { createNode, ADAPTERS, signingFields } from '../core/node.js';
import { qrMatrix, qrSvg } from '../core/qr.js';
import { checkKeyChange, prepareKeyChange } from '../core/keychange.js';

const FAST = { N: 2 ** 14, r: 8, p: 1 }; // the lowest the wallet accepts, to keep tests quick
const ZERO = new Uint8Array(32);
const ZERO_PHRASE = `${'abandon '.repeat(23)}art`; // the standard 24-word list's all-zero example

test('the word list is the standard 2048-word English list', () => {
  assert.equal(WORDS.length, 2048);
  assert.equal(createHash('sha256').update(`${WORDS.join('\n')}\n`).digest('hex'), '2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda');
});

test('24 words carry 256 bits and a check, like the standard examples', () => {
  assert.equal(entropyToPhrase(ZERO), ZERO_PHRASE);
  assert.deepEqual(phraseToEntropy(ZERO_PHRASE), ZERO);
  assert.equal(entropyToPhrase(new Uint8Array(32).fill(0xff)), `${'zoo '.repeat(23)}vote`);
  const random = crypto.getRandomValues(new Uint8Array(32));
  assert.deepEqual(phraseToEntropy(entropyToPhrase(random)), random);
});

test('typed words are forgiven for case, spaces and four-letter short forms, but a wrong word is caught', () => {
  assert.deepEqual(normalisePhrase('  ABAN   abandon\nzoo '), ['abandon', 'abandon', 'zoo']);
  assert.deepEqual(phraseToEntropy(`${'aban '.repeat(23)}art`), ZERO);
  assert.match(checkPhrase(`${'abandon '.repeat(23)}zoo`), /don’t check out/);
  assert.match(checkPhrase('abandon abandon'), /24 words/);
  assert.match(checkPhrase(`${'abandon '.repeat(23)}bitcoinz`), /isn’t on the list/);
  const words = entropyToPhrase(crypto.getRandomValues(new Uint8Array(32))).split(' ');
  [words[3], words[9]] = [words[9], words[3]];
  if (words[3] !== words[9]) assert.notEqual(checkPhrase(words.join(' ')), ''); // swapped words almost always fail the check
});

test('both keys come from the words by hashing alone, and the same words always give the same address', () => {
  const s0 = seedsFor(ZERO, 0), s1 = seedsFor(ZERO, 1);
  assert.equal(s0.lattice.length, 32);
  assert.equal(s0.hash.length, 48);
  assert.notDeepEqual(s0.lattice, s1.lattice);
  assert.notDeepEqual(s0.lattice, s0.hash.slice(0, 32)); // each key has its own label
  const a = addressFor(ZERO);
  assert.match(a, /^0x[0-9a-f]{64}$/);
  assert.equal(addressFor(ZERO), a);
  assert.equal(keysAddress(keysFor(ZERO, 0)), a);
  assert.notEqual(keysAddress(keysFor(ZERO, 1)), a); // new keys: today's chain would see a new address
});

test('keys from the words sign payments the chain accepts', () => {
  const keys = keysFor(ZERO, 0), network = { name: 'nostra-local' };
  const bytes = signPayment(keys, { to: addressFor(ZERO), amount: 5n, fee: 100000n, nonce: 0n }, network);
  const p = decodePayment(bytes, network);
  assert.equal(p.from, addressFor(ZERO));
  assert.ok(checkSignatures(p, network));
  assert.ok(!checkSignatures(p, { name: 'nostra-testnet-1' }), 'a signature is tied to its network');
});

test('the wallet file is locked with scrypt and AES-256-GCM, and only the right password opens it', async () => {
  const address = addressFor(ZERO);
  const vault = await lockVault({ address, secret: { kind: 'phrase', entropy: ZERO, generation: 0 }, password: 'practice-only-1234', params: FAST });
  assert.equal(vault.kdf.name, 'scrypt');
  assert.equal(vault.cipher.name, 'aes-256-gcm');
  assert.ok(!JSON.stringify(vault).includes('abandon'));
  const open = await openVault(vault, 'practice-only-1234');
  assert.deepEqual(open.entropy, ZERO);
  await assert.rejects(openVault(vault, 'practice-only-12345'), /password is wrong/);
  await assert.rejects(openVault({ ...vault, address: `0x${'1'.repeat(64)}` }, 'practice-only-1234'), /password is wrong/, 'the address is bound to the file');
  await assert.rejects(openVault({ ...vault, data: vault.data.replace(/^../, m => (m === '00' ? '01' : '00')) }, 'practice-only-1234'));
  assert.throws(() => readVault({ ...vault, kdf: { ...vault.kdf, N: 2 ** 30 } }), /won’t use/);
  assert.match(passwordProblem('short'), /at least/);
  await assert.rejects(lockVault({ address, secret: {}, password: 'short', params: FAST }), /at least/);
});

test('the normal scrypt setting is strong: 2^17 rounds with 128 MB', async () => {
  const { KDF } = await import('../core/vault.js');
  assert.deepEqual(KDF, { N: 2 ** 17, r: 8, p: 1 });
});

test('addresses: 0x and 64 lowercase characters; Ethereum addresses are refused', () => {
  const ok = `0x${'ab'.repeat(32)}`;
  assert.equal(addressProblem(ok), '');
  assert.match(addressProblem('0x52908400098527886E0F7030069857D2E4169EE7'), /Ethereum/);
  assert.match(addressProblem('0x52908400098527886e0f7030069857d2e4169ee7'), /Ethereum/);
  assert.match(addressProblem(ok.toUpperCase().replace('0X', '0x')), /lowercase/);
  assert.match(addressProblem(`0x${'g'.repeat(64)}`), /isn’t a Nostra address/);
  assert.match(addressProblem(''), /Enter/);
});

test('amounts and payment links', () => {
  assert.equal(toUnits('1.5'), 150_000_000n);
  assert.equal(toUnits('0.00000001'), 1n);
  assert.equal(toUnits('1.123456789'), null);
  assert.equal(toUnits('abc'), null);
  assert.equal(coins(150_000_000n), '1.5');
  assert.equal(coins(123_456_789_000_000n), '1,234,567.89');
  const a = `0x${'cd'.repeat(32)}`;
  assert.equal(paymentLink(a), a);
  assert.equal(paymentLink(a, '2.5'), `nostra:${a}?amount=2.5`);
  assert.deepEqual(readLink(`nostra:${a}?amount=2.5`), { address: a, amount: '2.5' });
  assert.equal(readLink('0x1234'), null);
});

test('portfolio numbers: payments by day, totals, fees and what can be spent', () => {
  const me = `0x${'aa'.repeat(32)}`, other = `0x${'bb'.repeat(32)}`, now = 20 * 86400 + 3600;
  const account = {
    address: me, spendable: '1000', balance: '1000',
    payments: [
      { from: other, to: me, amount: '500', fee: '10', time: now - 100, height: 5 },
      { from: me, to: other, amount: '200', fee: '10', time: now - 50, height: 6 },
      { from: me, to: other, amount: '100', fee: '10', time: null, height: null },
    ],
    mined: { count: 2, blocks: [{ reward: '1000000000' }, { reward: '1000000005' }] },
  };
  const days = byDay(account, { days: 3, now });
  assert.equal(days.length, 3);
  assert.deepEqual([days[2].in, days[2].out, days[2].fees], [1, 1, 10n]);
  const t = totals(account);
  assert.deepEqual([t.received, t.sent, t.fees, t.minedBlocks, t.minedListed], [500n, 200n, 10n, 2, 2000000005n], 'the payment still waiting for a block is not counted yet');
  assert.equal(spendable(account), 1000n - 110n);
  assert.deepEqual(feeSeries(account).map(p => p.v), [0, 10 / 1e8]);
});

test('the node module: one place for the address and the API, with features the screens can check', async () => {
  const calls = [], address = `0x${'aa'.repeat(32)}`;
  // answers as a node gives them: core/node.js refuses anything else
  const ANSWERS = [['accounts/', { address, balance: '0', spendable: '0', nonce: '0', nextNonce: '0', keysStored: false, generation: 0, payments: [], lastSent: null }], ['status', { height: 5 }], ['', { id: 'x' }]];
  const fake = async (url, options) => { calls.push([url, options?.method ?? 'GET', options?.body]); return Response.json(ANSWERS.find(([part]) => url.includes(part))[1]); };
  const node = createNode({ base: 'http://127.0.0.1:4310/api/', fetch: fake });
  await node.status();
  await node.account(`0x${'aa'.repeat(32)}`);
  await node.submit('beef');
  await node.work(`0x${'aa'.repeat(32)}`);
  assert.equal(calls[0][0], 'http://127.0.0.1:4310/api/status');
  assert.equal(calls[1][0], `http://127.0.0.1:4310/api/accounts/0x${'aa'.repeat(32)}`);
  assert.deepEqual(calls[2].slice(1), ['POST', '{"payment":"beef"}']);
  assert.ok(calls[3][0].includes('work?miner=0x'));
  assert.equal(node.features.keyChange, false);
  assert.equal(node.features.keysOnce, false);
  await assert.rejects(node.changeKeys(), /needs chain support/);
  // A node that reports the features switches them on, in the same object the screens hold.
  const { features } = node;
  const able = createNode({ base: 'http://127.0.0.1:4310/api', fetch: async (url, options) => { calls.push([url, options?.method ?? 'GET', options?.body]); return Response.json({ height: 5, features: { keyChange: true, keysOnce: true, mining: false } }); } });
  await able.status();
  assert.deepEqual([able.features.keyChange, able.features.keysOnce, able.features.mining], [true, true, true]);
  await able.changeKeys('beef');
  assert.deepEqual(calls.at(-1), ['http://127.0.0.1:4310/api/keys', 'POST', '{"change":"beef"}']);
  assert.equal(features.keyChange, false);
  assert.deepEqual(signingFields({ keysStored: true, generation: 0 }, 'me'), { from: 'me' });
  assert.deepEqual(signingFields({ keysStored: false, generation: 0 }, 'me'), {});
  assert.throws(() => createNode({ adapter: 'nope' }), /Unknown node type/);
  assert.ok(ADAPTERS['nostra-v0']);
  const down = createNode({ fetch: async () => { throw new Error('refused'); } });
  await assert.rejects(down.status(), /Can’t reach the node/);
  const refuses = createNode({ fetch: async () => Response.json({ error: 'Too small.' }, { status: 400 }) });
  await assert.rejects(refuses.status(), /Too small/);
});

test('QR codes have the right size and finder squares', () => {
  const address = `0x${'ab'.repeat(32)}`;
  const m = qrMatrix(address);
  assert.equal(m.length, 37); // version 5 for 66 characters
  for (const [x, y] of [[0, 0], [m.length - 7, 0], [0, m.length - 7]]) {
    for (let i = 0; i < 7; i++) {
      assert.ok(m[y][x + i] && m[y + 6][x + i] && m[y + i][x] && m[y + i][x + 6], 'finder edge');
    }
    assert.ok(m[y + 3][x + 3], 'finder centre');
  }
  assert.equal(qrMatrix('x'.repeat(200)).length, 57);
  assert.throws(() => qrMatrix('x'.repeat(300)), /too long/);
  assert.match(qrSvg(address), /^<svg/);
});

test('a key change is signed by both current keys and makes the next keys from the same words', () => {
  const request = prepareKeyChange({ entropy: ZERO, generation: 0, address: addressFor(ZERO), network: 'nostra-local', nonce: 3n });
  assert.equal(request.from, 0);
  assert.equal(request.to, 1);
  assert.equal(request.newLatticeKey.length, 1952 * 2);
  assert.equal(request.newHashKey.length, 32 * 2);
  assert.ok(checkKeyChange(request, keysFor(ZERO, 0)));
  assert.ok(!checkKeyChange(request, keysFor(ZERO, 1)));
  const next = keysFor(ZERO, 1);
  assert.equal(request.newHashKey, Buffer.from(next.hash.publicKey).toString('hex'));
  assert.ok(fromHex(request.message).length > 2000);
  // The chain reads the same bytes: a key change from this address, carrying the first keys until the chain keeps them.
  const change = decodePayment(fromHex(request.hex), { name: 'nostra-local' });
  assert.deepEqual([change.kind, change.from, change.generation, change.nonce, change.id], ['keyChange', addressFor(ZERO), 0, 3n, request.id]);
  assert.equal(request.hex.length / 2, 15_158);
  const later = prepareKeyChange({ entropy: ZERO, generation: 1, address: addressFor(ZERO), network: 'nostra-local', nonce: 4n });
  assert.equal(later.hex.length / 2, 13_206);
  assert.ok(checkKeyChange(later, keysFor(ZERO, 1)));
  assert.throws(() => prepareKeyChange({ entropy: ZERO, generation: 0, address: `0x${'ab'.repeat(32)}`, network: 'nostra-local', nonce: 0n }), /don’t belong/);
});
