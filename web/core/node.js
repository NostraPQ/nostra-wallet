// The one place that knows how to talk to a Nostra node. Everything else in the wallet calls these methods.
//
// To point the wallet at another node, change its address in Settings. To use a node with a different API
// (for example a later version of the chain), add an adapter below with the same method names and pick it in
// Settings. `features` says what the node can do, so the app can mark the rest "needs chain support".
// Features the node reports itself (in /api/status) are switched on as soon as the wallet reads its status.

const DEFAULT_TIMEOUT = 15_000, FAUCET_TIMEOUT = 60_000;

class NodeError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

// --- What a node may answer (a private report, 20 Dec 2026) ----------------------------------------------------------------
// Every answer is read up to MAX_ANSWER bytes and checked here, once, before any screen shows it, counts with it or a payment
// is signed by it. A real answer is well under 100 KB; one without an end would fill this device's memory. Amounts and
// counters are plain decimal text, `keysStored` is true or false, the key generation is a whole number, as every node of
// ours writes them. An account that doesn't read right is refused whole; in lists that only inform, a bad row is left out.
export const MAX_ANSWER = 2_000_000;
export async function capped(response, most = MAX_ANSWER) {
  if (!response.body) return '';
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > most) { reader.cancel().catch(() => {}); throw Object.assign(new Error('too long'), { long: true }); }
    text += decoder.decode(value, { stream: true });
  }
}
const DECIMAL = /^(0|[1-9]\d{0,19})$/, HEX64 = /^[0-9a-f]{64}$/, ADDRESS = /^0x[0-9a-f]{64}$/, HEX = /^(?:[0-9a-f]{2})+$/;
const MAX_ROWS = 1000, MAX_SIGNED = 200_000; // the node lists 50 payments, 60 balances, 100 waiting; signed bytes are 26 KB as hex
const isDecimal = v => typeof v === 'string' && DECIMAL.test(v);
const whole = v => (Number.isSafeInteger(v) && v >= 0 ? v : null), size = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const text = (v, most = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').slice(0, most) : '');
const isRow = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v), rows = v => (Array.isArray(v) ? v.slice(0, MAX_ROWS).filter(isRow) : []);
const odd = what => new NodeError(`The node’s answer isn’t right (${what}), so this wallet doesn’t use it.`, 0);
// One payment, or null if it doesn't read right.
function cleanPayment(p) {
  if (!isRow(p) || typeof p.id !== 'string' || !HEX64.test(p.id) || typeof p.from !== 'string' || !ADDRESS.test(p.from) || typeof p.to !== 'string' || !ADDRESS.test(p.to)) return null;
  if (!isDecimal(p.amount) || !isDecimal(p.fee) || !isDecimal(p.nonce)) return null;
  if (p.height !== null && p.height !== undefined && whole(p.height) === null) return null;
  const change = p.kind === 'keyChange'; // it moves no coins, and names its own account twice
  if (change && (p.from !== p.to || p.amount !== '0')) return null;
  const generation = whole(p.generation);
  return { id: p.id, kind: change ? 'keyChange' : 'payment', from: p.from, to: p.to, amount: p.amount, fee: p.fee, nonce: p.nonce,
    ...(generation !== null && { generation }), height: p.height ?? null, time: whole(p.time), confirmations: p.height ? whole(p.confirmations) ?? 0 : 0 };
}
export function cleanAccount(a, address) {
  if (a.address !== undefined && a.address !== address) throw odd('another address');
  for (const field of ['balance', 'spendable', 'nonce', 'nextNonce']) if (!isDecimal(a[field])) throw odd(field);
  if (a.keysStored !== undefined && typeof a.keysStored !== 'boolean') throw odd('keysStored');
  if (a.generation !== undefined && (whole(a.generation) === null || a.generation > 0xffff_ffff)) throw odd('generation');
  const list = a.payments ?? [];
  if (!Array.isArray(list) || list.length > MAX_ROWS) throw odd('payments');
  const payments = list.map(cleanPayment), last = a.lastSent === null || a.lastSent === undefined ? null : cleanPayment(a.lastSent);
  if (payments.some(p => !p || (p.from !== address && p.to !== address))) throw odd('payments');
  if (a.lastSent && last?.from !== address) throw odd('lastSent');
  return {
    address, balance: a.balance, spendable: a.spendable, nonce: a.nonce, nextNonce: a.nextNonce, keysStored: a.keysStored === true, generation: a.generation ?? 0,
    keyChangeWaiting: a.keyChangeWaiting === true, payments, lastSent: last, count: whole(a.count) ?? 0,
    mined: {
      count: whole(a.mined?.count) ?? 0,
      blocks: rows(a.mined?.blocks).filter(b => whole(b.height) !== null && HEX64.test(text(b.id)) && (b.reward === undefined || isDecimal(b.reward)))
        .map(b => ({ height: b.height, id: b.id, time: whole(b.time) ?? 0, ...(b.reward !== undefined && { reward: b.reward }) })),
    },
    balances: rows(a.balances).filter(b => whole(b.time) !== null && isDecimal(b.balance)).map(b => ({ time: b.time, balance: b.balance })),
  };
}
function cleanStatus(s) {
  if (whole(s.height) === null) throw odd('height');
  return {
    network: text(s.network), genesis: text(s.genesis), height: s.height, tip: text(s.tip), difficulty: typeof s.difficulty === 'string' && /^\d{1,40}$/.test(s.difficulty) ? s.difficulty : '0',
    peers: whole(s.peers) ?? 0, waiting: whole(s.waiting) ?? 0, ...(typeof s.synced === 'boolean' && { synced: s.synced }), ...(isDecimal(s.feePerKB) && { feePerKB: s.feePerKB }),
    features: isRow(s.features) ? s.features : {},
  };
}
const cleanNetwork = n => ({ name: text(n.name), id: text(n.id), mining: text(n.mining), signatures: text(n.signatures), version: text(n.version, 40), settled: { usual: whole(n.settled?.usual) ?? 0 } });
const cleanStats = s => ({ height: whole(s.height) ?? 0, power: size(s.power), blockTime: size(s.blockTime), day: { miners: whole(s.day?.miners) ?? 0, payments: whole(s.day?.payments) ?? 0, blocks: whole(s.day?.blocks) ?? 0 } });
const cleanCharts = c => ({ points: rows(c.points).filter(p => whole(p.time) !== null).map(p => ({ time: p.time, power: size(p.power), difficulty: size(p.difficulty), blockTime: size(p.blockTime), payments: size(p.payments), blocks: size(p.blocks), miners: size(p.miners) })) });
const cleanSigned = a => {
  const hex = v => typeof v === 'string' && v.length <= MAX_SIGNED && HEX.test(v);
  if (!hex(a.payment)) throw odd('signed payment');
  return { payment: a.payment, keys: isRow(a.keys) && hex(a.keys.lattice) && hex(a.keys.hash) ? { lattice: a.keys.lattice, hash: a.keys.hash } : null };
};

// Our own chain, as in chain/api.js. Amounts are strings in the smallest unit; ids are plain hex.
const nostraV0 = {
  name: 'nostra-v0',
  title: 'Nostra chain (this project)',
  features: {
    send: true,
    faucet: true,
    signedPayments: true, // can return a payment exactly as signed, so both signatures can be checked
    mining: true, // GET/POST work
    keyChange: false, // a "change keys" transaction: on when the node reports it
    keysOnce: false, // keys stored on chain once, later payments leave them out: on when the node reports it
    phraseBackup: true, // the 24 words live only in the wallet, so the chain doesn't need to know
  },
  paths: {
    status: () => 'status',
    network: () => 'network',
    stats: () => 'stats',
    charts: span => `charts/${span}`,
    blocks: limit => `blocks?limit=${limit}`,
    account: address => `accounts/${address}`,
    payment: id => `payments/${id}`,
    waiting: () => 'payments?limit=100',
    signed: id => `signed/${id}`,
    submit: () => 'payments',
    keys: () => 'keys',
    faucet: () => 'faucet',
    work: miner => `work?miner=${miner}`,
    submitWork: () => 'work',
  },
};

export const ADAPTERS = { [nostraV0.name]: nostraV0 };
export const DEFAULT_ADAPTER = nostraV0.name;

// Only these may be switched on by the node. The others are what this adapter itself can do.
const REPORTED = ['keyChange', 'keysOnce'];

// The payment fields that pick the right form. Once the chain keeps an account's keys (or after a key change),
// payments name the address and leave the keys out: the short form, about 2 KB smaller.
export const signingFields = (account, address) => (account?.keysStored === true || account?.generation > 0 ? { from: address } : {});

// `base` is where the API lives: "/api" in the app (the app forwards it to the node), or a full
// address like "http://127.0.0.1:4310/api" when the desktop miner talks to the node itself.
export function createNode({ base = '/api', adapter = DEFAULT_ADAPTER, fetch: get = globalThis.fetch, timeout = DEFAULT_TIMEOUT, web = false } = {}) {
  const kind = ADAPTERS[adapter];
  if (!kind) throw new Error(`Unknown node type: ${adapter}.`);
  const root = base.replace(/\/+$/, '');

  async function call(path, body, wait = timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), wait);
    let response, answer;
    try {
      try {
        response = await get(`${root}/${path}`, {
          signal: controller.signal,
          cache: 'no-store', // a balance is never read from the browser's own store of old answers
          ...(body !== undefined && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        });
      } catch {
        if (controller.signal.aborted) throw Object.assign(new NodeError('The node took too long to answer. Try again in a moment.', 0), { slow: true });
        throw new NodeError(web ? 'Can’t reach the node. Check your internet connection and try again.' : 'Can’t reach the node. Check that it’s running, or change its address in Settings.', 0);
      }
      // The timer also covers reading the reply, so a node that stalls halfway can't hang the wallet.
      // A reply that isn't the node's (a hotel wifi's sign-in page, a proxy's error) says nothing, whatever its status: it
      // must never pass for an answer, so it has no status either (a "404" from a proxy doesn't mean "not there").
      answer = await capped(response).then(JSON.parse).catch(e => (controller.signal.aborted ? null : e?.long ? 'long' : 'unreadable'));
      if (answer === 'long') throw new NodeError('The node’s answer is far too long, so this wallet stopped reading it.', 0);
      if (answer !== null && typeof answer !== 'object') throw new NodeError('The node didn’t answer properly.', 0);
      if (answer === null && !controller.signal.aborted) throw new NodeError('The node didn’t answer properly.', 0);
      if (answer === null) throw Object.assign(new NodeError('The node took too long to answer. Try again in a moment.', 0), { slow: true });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new NodeError(text(answer.error, 400) ? `The node says: “${text(answer.error, 400)}”` : 'The node refused this.', response.status); // its words, marked as its own
    return answer;
  }

  const p = kind.paths;
  const features = { ...kind.features };
  // Changes `features` in place, so screens holding it see the change.
  const learn = answer => {
    for (const name of REPORTED) features[name] = answer?.features?.[name] === true;
    return answer;
  };
  return {
    adapter: kind.name,
    title: kind.title,
    base: root,
    features,
    status: async () => learn(cleanStatus(await call(p.status()))),
    network: async () => cleanNetwork(await call(p.network())),
    stats: async () => cleanStats(await call(p.stats())),
    charts: async (span = 'day') => cleanCharts(await call(p.charts(span))),
    blocks: async (limit = 20) => rows(await call(p.blocks(limit))),
    account: async address => cleanAccount(await call(p.account(address)), address),
    // The payment asked for, or an error: an answer about another payment is no answer.
    payment: async id => {
      const found = cleanPayment(await call(p.payment(id)));
      if (!found || found.id !== id) throw odd('another payment');
      return found;
    },
    // The newest payments still waiting for a block, for every address (the node lists up to 100).
    waiting: async () => rows((await call(p.waiting())).waiting).map(cleanPayment).filter(Boolean),
    // { payment, keys }: the payment exactly as signed, as hex. The short forms leave the keys out, so the node adds
    // the keys it keeps for the sender ({ lattice, hash } as hex), or none if it doesn't have them.
    signed: async id => cleanSigned(await call(p.signed(id))),
    submit: hex => call(p.submit(), { payment: hex }),
    // The faucet signs each gift with both signatures, one gift at a time, so its answer can take a while when
    // several people ask at once. It gets a longer wait than other requests.
    faucet: address => call(p.faucet(), { address }, Math.max(timeout, FAUCET_TIMEOUT)),
    work: miner => call(p.work(miner)),
    submitWork: header => call(p.submitWork(), { header }),
    // Sends a signed key change (the `hex` from prepareKeyChange). Answers { id, generation }.
    changeKeys: async hex => {
      if (!features.keyChange) throw new NodeError('Changing keys needs chain support. This node can’t do it yet.', 501);
      return call(p.keys(), { change: hex });
    },
  };
}

export { NodeError };
