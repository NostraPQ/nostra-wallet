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
export const signingFields = (account, address) => (account?.keysStored || account?.generation > 0 ? { from: address } : {});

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
        throw new NodeError(web ? 'Can’t reach the node. Check your internet connection and try again.' : 'Can’t reach the node. Check that it’s running, or change its address in Settings.', 0);
      }
      // The timer also covers reading the reply, so a node that stalls halfway can't hang the wallet.
      // A reply that isn't the node's (a hotel wifi's sign-in page, a proxy's error) says nothing, whatever its status: it
      // must never pass for an answer, so it has no status either (a "404" from a proxy doesn't mean "not there").
      answer = await response.json().catch(() => (controller.signal.aborted ? null : 'unreadable'));
      if (answer !== null && typeof answer !== 'object') throw new NodeError('The node didn’t answer properly.', 0);
      if (answer === null && !controller.signal.aborted) throw new NodeError('The node didn’t answer properly.', 0);
      if (answer === null) throw Object.assign(new NodeError('The node took too long to answer. Try again in a moment.', 0), { slow: true });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new NodeError(answer.error ?? 'The node refused this.', response.status);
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
    status: async () => learn(await call(p.status())),
    network: () => call(p.network()),
    stats: () => call(p.stats()),
    charts: (span = 'day') => call(p.charts(span)),
    blocks: (limit = 20) => call(p.blocks(limit)),
    account: address => call(p.account(address)),
    payment: id => call(p.payment(id)),
    // The newest payments still waiting for a block, for every address (the node lists up to 100).
    waiting: async () => (await call(p.waiting())).waiting ?? [],
    // { payment, keys }: the payment exactly as signed, as hex. The short forms leave the keys out, so the node adds
    // the keys it keeps for the sender ({ lattice, hash } as hex), or none if it doesn't have them.
    signed: async id => { const a = await call(p.signed(id)); return { payment: a.payment, keys: a.keys ?? null }; },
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
