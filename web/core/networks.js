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
//   faucet       false: this wallet never shows or asks a faucet on this network, whatever the node offers
//   hidden       true: never offered or named as a choice, and refused if a node turns out to be on it
const network = (id, name, title, label, kind, genesis, { blockSeconds = 60, port = 4300, api = 4310, node = '', explorer = '', faucet = false, hidden = false } = {}) =>
  Object.freeze({ id, name, title, label, kind, genesis, blockSeconds, port, api, node, explorer, faucet, hidden });

export const NETWORKS = Object.freeze({
  testnet: network('testnet', 'nostra-testnet-1', 'Nostra testnet', 'Testnet', 'test', '881fecc45740a67df2500d23f90f1b94585047bb95a993954d31859586539826',
    { node: 'https://nostra.sh', explorer: 'https://explorer.nostra.sh', faucet: true }),
  // Mainnet has no first block yet, so it has no genesis id here and the wallet signs nothing for it.
  mainnet: network('mainnet', 'nostra-mainnet-1', 'Nostra', 'Mainnet', 'main', null, { port: 4200, api: 4210, hidden: true }),
  // A private network with mainnet's rules, for trying them out. Nothing on it is mainnet.
  rehearsal: network('rehearsal', 'nostra-rehearsal-1', 'Nostra mainnet rehearsal', 'Practice network', 'practice', 'c2e321c303c8ffa0ebeb9539a855f67def14fde65313b4d770e1f2465c9f3877', { port: 4250, api: 4260 }),
  local: network('local', 'nostra-local', 'Nostra on this computer', 'Practice network', 'practice', 'ee08267e8e2ef29ee71f6d68151425989080a19cba4d1ee6b241c5c271e30897', { blockSeconds: 5, faucet: true }),
  instant: network('instant', 'nostra-instant', 'Nostra test', 'Practice network', 'practice', '4fa3727820a2d9d33460d1aa539b49c0851e08ec191514cbe627cbcb63c2734c', { faucet: true }),
});

export const DEFAULT_NETWORK = 'testnet';
// A network's name as it may stand in a wallet file or on the page: short, plain letters.
export const NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;

export const networkNamed = name => Object.values(NETWORKS).find(n => n.name === name) ?? null;
// The networks a person may be offered to choose from.
export const offered = () => Object.values(NETWORKS).filter(n => !n.hidden && n.kind !== 'practice');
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
