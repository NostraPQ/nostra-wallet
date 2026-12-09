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
const network = (id, name, title, label, kind, genesis, { blockSeconds = 60, port = 4300, api = 4310, node = '', explorer = '', web = '', faucet = false, hidden = false, final = 7, season = false, cli = '' } = {}) =>
  Object.freeze({ id, name, title, label, kind, genesis, blockSeconds, port, api, node, explorer, web, faucet, hidden, final, season, cli });

// Mainnet's number of confirmations for a final payment (founder's decision L6, 9 December 2026).
const MAIN_FINAL = 100;
// Where each network's node API lives for the web wallet (head, L22, 9 December 2026). The mainnet's is on the
// explorer's host from the start; the testnet's moves to its own host. Each is one line to change, together with the
// wallet site's connect-src. Until a person picks a network, the web wallet
// keeps asking its own site's /api, as it does today.
const TESTNET_API = 'https://testnet.nostra.sh/api';
const MAINNET_API = 'https://explorer.nostra.sh/api';
// The rehearsal's public API. Not used by this wallet (the rehearsal can't be picked on the web); a local test build
// points at it.
export const REHEARSAL_API = 'https://explorer.nostra.sh/rehearsal/api';
// The explorers (head, L22). The mainnet's is explorer.nostra.sh. The testnet's moves to testnet.nostra.sh at the
// mainnet start, with the same paths: then this is the one line to change.
const TESTNET_EXPLORER = 'https://explorer.nostra.sh';
const MAINNET_EXPLORER = 'https://explorer.nostra.sh';
// The node a desktop wallet uses for mainnet: not decided yet, so none.
const MAINNET_NODE = '';

export const NETWORKS = Object.freeze({
  testnet: network('testnet', 'nostra-testnet-1', 'Nostra testnet', 'Testnet', 'test', '881fecc45740a67df2500d23f90f1b94585047bb95a993954d31859586539826',
    { node: 'https://nostra.sh', explorer: TESTNET_EXPLORER, web: TESTNET_API, faucet: true, season: true }),
  // Mainnet: real N, no faucet, no season, and a payment is final at 100 confirmations.
  // It has no first block yet, so it has no genesis id here and the wallet signs nothing for it. It opens with
  // that id and a node address, and with nothing else: every other difference is already in this entry.
  mainnet: network('mainnet', 'nostra-mainnet-1', 'Nostra', 'Mainnet', 'main', null, { port: 4200, api: 4210, node: MAINNET_NODE, explorer: MAINNET_EXPLORER, web: MAINNET_API, hidden: true, final: MAIN_FINAL }),
  // A network with mainnet's rules and coins without value, for trying those rules out. Nothing on it is mainnet.
  // The wallet behaves on it as on mainnet (no faucet, no season, final at 100) and says that its coins are test coins.
  rehearsal: network('rehearsal', 'nostra-rehearsal-1', 'Nostra mainnet rehearsal', 'Rehearsal', 'test', 'af15e895acec8e28cd2e50bbeb7d5a036d668eba87723c2b601eb82780aea7cf', { port: 4250, api: 4260, final: MAIN_FINAL, cli: '--network rehearsal' }),
  local: network('local', 'nostra-local', 'Nostra on this computer', 'Practice network', 'practice', 'ee08267e8e2ef29ee71f6d68151425989080a19cba4d1ee6b241c5c271e30897', { blockSeconds: 5, faucet: true, cli: '--network local' }),
  instant: network('instant', 'nostra-instant', 'Nostra test', 'Practice network', 'practice', '4fa3727820a2d9d33460d1aa539b49c0851e08ec191514cbe627cbcb63c2734c', { faucet: true }),
});

export const DEFAULT_NETWORK = 'testnet';
// A network's name as it may stand in a wallet file or on the page: short, plain letters.
export const NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;

export const networkNamed = name => Object.values(NETWORKS).find(n => n.name === name) ?? null;
// The networks a person may be offered to choose from: open ones with a node of their own.
export const offered = () => Object.values(NETWORKS).filter(n => !n.hidden && n.kind !== 'practice' && n.genesis && n.node);
// The networks the web wallet can be switched between: open ones with a web API. The choice shows only with two or more.
export const webChoices = () => Object.values(NETWORKS).filter(n => !n.hidden && n.genesis && n.web);
// The API a web wallet asks: the picked network's, when it can be picked; otherwise its own site's /api, as before.
export const webApi = picked => webChoices().find(n => n.id === picked)?.web || '/api';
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
//           'none'     no status yet
export function readNetwork(status) {
  if (!status?.network) return { network: null, problem: 'none', text: '' };
  const net = networkNamed(status.network);
  if (!net) return { network: null, problem: 'unknown', text: `This node is on ${titleOf(status.network)}, a network this wallet doesn’t know.` };
  if (net.hidden || !net.genesis) return { network: net, problem: 'closed', text: 'This node is on a network that this version of the wallet doesn’t work with.' };
  if (status.genesis && status.genesis !== net.genesis) return { network: net, problem: 'genesis', text: `This node says it is on the ${net.title}, but its first block is a different one. It is not the ${net.title}.` };
  return { network: net, problem: '', text: '' };
}

// The network a wallet file belongs to. Files made before the wallet wrote this down are testnet files, since
// only the testnet existed; `seen` is the network this device first used such a file on, if it kept one.
export function fileNetwork(vault, seen = '') {
  if (typeof vault?.network === 'string' && vault.network) return vault.network;
  return typeof seen === 'string' && NAME.test(seen) ? seen : NETWORKS[DEFAULT_NETWORK].name;
}

// Why this wallet file can't be used on this network, in words for the person. '' when it can.
export function fileProblem(vault, net, seen = '') {
  if (!vault || !net) return '';
  const made = fileNetwork(vault, seen);
  if (made === net.name) return '';
  return `This wallet file is for ${article(made)}. This node is on ${article(net.name)}. Nothing is signed or sent here. To use the same 24 words on another network, restore the wallet from its words while connected to that network.`;
}
const article = name => { const t = titleOf(name); return networkNamed(name) ? `the ${t}`.replace('the Nostra on', 'Nostra on') : t; };

// The network to sign for: always the file's own, with the list's name and first block. The node only has to be
// on that same network. Anything else stops here, before a key is touched.
export function signingNetwork(vault, status, seen = '') {
  const stop = text => Object.assign(new Error(`${text} Nothing was signed.`), { final: true });
  const read = readNetwork(status);
  if (read.problem === 'none') throw stop('The wallet doesn’t know yet which network the node is on.');
  if (read.problem) throw stop(read.text);
  const wrong = fileProblem(vault, read.network, seen);
  if (wrong) throw stop(wrong.replace(' Nothing is signed or sent here.', ''));
  return { name: read.network.name, genesis: read.network.genesis };
}
