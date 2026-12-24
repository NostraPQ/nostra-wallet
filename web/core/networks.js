// The networks this wallet knows, in one list. Everything that depends on the network reads it from here:
// the name and first block that every signature carries, where the node and the explorer live, whether there is
// a faucet, and whether the network is offered at all.
//
// The values are the node's own (chain/rules.js; for mainnet and its rehearsal, the mainnet rules). The wallet's
// tests compare them, so a change there can't go unnoticed here.
//
//   name         part of every signature, with `genesis`
//   genesis      the id of the network's first block, or null while the network has none: nothing can be signed for it
//   kind         'test' (coins without value), 'main' (real coins), 'practice' (a private network for trying things)
//   node         the node a desktop wallet uses unless another is chosen ('' : none yet)
//   port, api    where a node of this network listens on its own computer
//   explorer     the block explorer, or '' when there is none
//   web          the node API a web wallet asks when this network is picked ('' : this network can't be picked on the web)
//   faucet       false: this wallet never shows or asks a faucet on this network, whatever the node offers
//   final        confirmations (the payment's own block counted) after which this wallet calls a payment final
//   season       true: the network pays node rewards from a season's pool, so the commands and words for it show
//   cli          what a `nostra` command needs to join this network ('' : it is the one the command joins by itself)
//   hidden       true: never offered or named as a choice, and refused if a node turns out to be on it
//   feePerKB     the lowest fee its nodes take for each 1,000 bytes, in units (the chain's `feePerKB`)
//   start        the time its first block could be made, in seconds since 1970 (the chain's `startTime`): with blockSeconds it
//                says how high the chain can honestly be, so a node can't make up a height (core/trust.js)
const network = (id, name, title, label, kind, genesis, { blockSeconds = 60, start = 0, port = 4300, api = 4310, node = '', explorer = '', web = '', faucet = false, hidden = false, final = 7, season = false, cli = '', feePerKB = FEE_PER_KB, anchor = null } = {}) =>
  Object.freeze({ id, name, title, label, kind, genesis, blockSeconds, start, port, api, node, explorer, web, faucet, hidden, final, season, cli, feePerKB, anchor });

// When each network's first block could be made (chain/rules.js START, REHEARSAL_START, MAINNET_START).
const TESTNET_START = Date.UTC(2026, 11, 3) / 1000, REHEARSAL_START = Date.UTC(2026, 11, 9) / 1000, MAINNET_START = Date.UTC(2026, 11, 14, 14, 38, 5) / 1000;

// The lowest fee for each 1,000 bytes: 0.0001 coins, and 0.001 on networks that run the mainnet's rules (the
// mainnet and its rehearsal), so filling blocks with junk costs more there.
const FEE_PER_KB = 10_000n, MAINNET_FEE_PER_KB = 100_000n;

// Mainnet's number of confirmations for a final payment.
const MAIN_FINAL = 100;
// Where each network's node API lives for the web wallet. The mainnet's is on the
// explorer's host from the start; the testnet's moves to its own host. Each is one line to change, together with the
// wallet site's connect-src. Until a person picks a network, the web wallet asks the mainnet's.
// (startNetwork, webApi)
const TESTNET_API = 'https://testnet.nostra.sh/api';
const MAINNET_API = 'https://explorer.nostra.sh/api';
// The rehearsal's public API. Not used by this wallet (the rehearsal can't be picked on the web); a local test build
// points at it.
export const REHEARSAL_API = 'https://explorer.nostra.sh/rehearsal/api';
// The explorers. The mainnet's is explorer.nostra.sh. The testnet's moves to testnet.nostra.sh at the
// mainnet start, with the same paths: then this is the one line to change.
const TESTNET_EXPLORER = 'https://testnet.nostra.sh';
const MAINNET_EXPLORER = 'https://explorer.nostra.sh';
// The public node a desktop wallet names for mainnet (its own node still does the work).
const MAINNET_NODE = 'https://explorer.nostra.sh';
// A real block of each open network, deep in its chain when this version was made: the highest height a node may claim is
// counted from it, not from the network's start, so the room a lying node gets stays about a day (core/trust.js,
// a private report, 20 Dec 2026). Each version moves these up. mainnet 14000 = d7a49877…0b65, testnet 24000 = 926544e4…ebb4.
const MAINNET_ANCHOR = Object.freeze({ height: 14000, time: 1798094666 }), TESTNET_ANCHOR = Object.freeze({ height: 24000, time: 1798040540 });

export const NETWORKS = Object.freeze({
  testnet: network('testnet', 'nostra-testnet-1', 'Nostra testnet', 'Testnet', 'test', '881fecc45740a67df2500d23f90f1b94585047bb95a993954d31859586539826',
    { start: TESTNET_START, node: 'https://nostra.sh', explorer: TESTNET_EXPLORER, web: TESTNET_API, faucet: true, season: true, anchor: TESTNET_ANCHOR, cli: '--network testnet' }),
  // Mainnet: real N, no faucet, no season, and a payment is final at 100 confirmations.
  mainnet: network('mainnet', 'nostra-mainnet-1', 'Nostra', 'Mainnet', 'main', 'cb1732f5204bf3b933d01f6a96f822279ccd11bceceb9ca20cd7baae2af72967', { start: MAINNET_START, port: 4200, api: 4210, node: MAINNET_NODE, explorer: MAINNET_EXPLORER, web: MAINNET_API, final: MAIN_FINAL, feePerKB: MAINNET_FEE_PER_KB, anchor: MAINNET_ANCHOR, cli: '--network mainnet' }),
  // A network with mainnet's rules and coins without value, for trying those rules out. Nothing on it is mainnet.
  // The wallet behaves on it as on mainnet (no faucet, no season, final at 100) and says that its coins are test coins.
  rehearsal: network('rehearsal', 'nostra-rehearsal-1', 'Nostra mainnet rehearsal', 'Rehearsal', 'test', 'af15e895acec8e28cd2e50bbeb7d5a036d668eba87723c2b601eb82780aea7cf', { start: REHEARSAL_START, port: 4250, api: 4260, final: MAIN_FINAL, feePerKB: MAINNET_FEE_PER_KB, cli: '--network rehearsal' }),
  local: network('local', 'nostra-local', 'Nostra on this computer', 'Practice network', 'practice', 'ee08267e8e2ef29ee71f6d68151425989080a19cba4d1ee6b241c5c271e30897', { blockSeconds: 5, start: TESTNET_START, faucet: true, cli: '--network local' }),
  instant: network('instant', 'nostra-instant', 'Nostra test', 'Practice network', 'practice', '4fa3727820a2d9d33460d1aa539b49c0851e08ec191514cbe627cbcb63c2734c', { start: TESTNET_START, faucet: true }),
});

export const DEFAULT_NETWORK = 'testnet';
// A network's name as it may stand in a wallet file or on the page: short, plain letters.
export const NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;

export const networkNamed = name => Object.values(NETWORKS).find(n => n.name === name) ?? null;
// The networks a person may be offered to choose from: open ones with a node of their own.
export const offered = () => Object.values(NETWORKS).filter(n => !n.hidden && n.kind !== 'practice' && n.genesis && n.node);
// The network a wallet starts on when no one has chosen: the mainnet once it is open, the testnet before that.
// (`list` is for the tests: a list in the same shape as NETWORKS.)
export const startNetwork = (list = NETWORKS) => (list.mainnet?.genesis && !list.mainnet.hidden ? 'mainnet' : DEFAULT_NETWORK);
// The networks the web wallet can be switched between: open ones with a web API. The choice shows only with two or more.
export const webChoices = (list = NETWORKS) => Object.values(list).filter(n => !n.hidden && n.genesis && n.web);
// The API a web wallet asks: the picked network's, when it can be picked. With nothing picked: while only one network
// is open, its own site's /api, as before; once there are two, the network it starts on (the mainnet).
export function webApi(picked, list = NETWORKS) {
  const open = webChoices(list);
  if (open.length < 2) return '/api'; // one network open: the site's own node, whatever was picked
  const on = open.find(n => n.id === picked) ?? open.find(n => n.id === startNetwork(list));
  return on?.web || '/api';
}
// A network picked on the website, as kept in the browser: its id and the day it was picked. The testnet counts only
// on the day it was picked, so each new day the website opens where N is real. '' : nothing picked, no longer, or a
// network the website can't be switched to.
export const pickFor = (id, day, today, list = NETWORKS) => (!webChoices(list).some(n => n.id === id) || (!realCoins(list[id]) && day !== today) ? '' : id);
// Real coins or not. Only a network on the list with kind 'main' has real N; anything else is said to be a test.
export const realCoins = net => net?.kind === 'main';
// Confirmations for a final payment on this network. Before the network is known, the default network's.
export const finalAt = net => net?.final ?? NETWORKS[DEFAULT_NETWORK].final;
// What the coins are called in a sentence: "N" on mainnet, "testnet N" or "rehearsal N" where they have no value.
export const coinWord = net => (realCoins(net) ? 'N' : net?.id === 'rehearsal' ? 'rehearsal N' : net?.kind === 'practice' ? 'practice N' : 'testnet N');
export const hasFaucet = (net, features) => Boolean(net?.faucet && features?.faucet);
// What to call a network that may not be on the list, safely: its title, else its name if that is a plain one.
export const titleOf = name => networkNamed(name)?.title ?? (typeof name === 'string' && NAME.test(name) ? `“${name}”` : 'an unknown network');

// What the wallet makes of a node's status ({ network, genesis }).
//   problem ''         a network on the list, with the right first block
//           'genesis'  the name of a network on the list, but another first block: not that network
//           'closed'   a network this version doesn't work with (hidden, or without a first block)
//           'unknown'  not on the list
//           'other'    a good network, but not the one this wallet is set to (`want`, its id)
//           'none'     no status yet
// A private practice network is let through whatever is set: developers point a wallet at one, and a signature for it
// is worth nothing anywhere else.
export function readNetwork(status, want = '') {
  if (!status?.network) return { network: null, problem: 'none', text: '' };
  const net = networkNamed(status.network);
  if (!net) return { network: null, problem: 'unknown', text: `This node is on ${titleOf(status.network)}, a network this wallet doesn’t know.` };
  if (net.hidden || !net.genesis) return { network: net, problem: 'closed', text: 'This node is on a network that this version of the wallet doesn’t work with.' };
  if (status.genesis && status.genesis !== net.genesis) return { network: net, problem: 'genesis', text: `This node says it is on the ${spoken(net)}, but its first block is a different one. It is not the ${spoken(net)}.` };
  if (want && net.id !== want && net.kind !== 'practice') return { network: net, problem: 'other', text: `This node is on the ${spoken(net)}, but this wallet is set to the ${spoken(NETWORKS[want])}.` };
  return { network: net, problem: '', text: '' };
}

// The network a wallet file belongs to. Files made before the wallet wrote this down are testnet files, since
// only the testnet existed; `seen` is the network this device first used such a file on, if it kept one.
export function fileNetwork(vault, seen = '') {
  if (typeof vault?.network === 'string' && vault.network) return vault.network;
  return typeof seen === 'string' && NAME.test(seen) ? seen : NETWORKS[DEFAULT_NETWORK].name;
}

// One wallet, every network. A wallet made from 24 words has the same address on each network, so its file works on all
// of them: its keys come from the words and from that network's own count of key changes. A watched address is the same
// address everywhere too. Files from before this rule name one network in a plain line outside the lock; that line is
// left as it is and not used for them, so no saved file has to be written again. `kind` is the unlocked file's ('phrase'
// or 'keys'); before unlocking it isn't known, and the file is let through until it is. Only a file that holds keys
// without words (from before 0.3.1) stays on one network: the one it names, else the testnet or where it was first used.
export const anyNetwork = (vault, kind = '') => vault?.type === 'nostra-watch' || (vault?.type === 'nostra-wallet' && vault.version === 2 && kind !== 'keys');

// Why this wallet file can't be used on this network, in words for the person. '' when it can.
export function fileProblem(vault, net, seen = '', kind = '') {
  if (!vault || !net) return '';
  if (anyNetwork(vault, kind)) return '';
  const made = fileNetwork(vault, seen);
  if (made === net.name) return '';
  if (kind === 'keys') return `This wallet file holds keys without 24 words, from an older wallet, and works on ${article(made)} only. Nothing is signed or sent here. To use this network, make a 24-word wallet.`;
  return `This wallet file is for ${article(made)}. This node is on ${article(net.name)}. Nothing is signed or sent here.`;
}
// A network in a sentence: the mainnet's title is "Nostra" alone, so it is said "the Nostra mainnet".
const spoken = net => (net.kind === 'main' ? 'Nostra mainnet' : net.title);
const article = name => { const n = networkNamed(name); return n ? `the ${spoken(n)}`.replace('the Nostra on', 'Nostra on') : titleOf(name); };

// The network to sign for: the one this wallet is set to (`want`), with the list's name and first block. The node has to
// be on that same network: it never chooses what is signed. Anything else stops here, before a key is touched.
export function signingNetwork(vault, status, seen = '', kind = '', want = '') {
  const stop = text => Object.assign(new Error(`${text} Nothing was signed.`), { final: true });
  const read = readNetwork(status, want);
  if (read.problem === 'none') throw stop('The wallet doesn’t know yet which network the node is on.');
  if (read.problem) throw stop(read.text);
  const wrong = fileProblem(vault, read.network, seen, kind);
  if (wrong) throw stop(wrong.replace(' Nothing is signed or sent here.', ''));
  return { name: read.network.name, genesis: read.network.genesis };
}
