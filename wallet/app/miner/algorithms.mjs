// Mining methods the desktop miner can use. Add a new one here and the miner and the screen pick it up.
// Each method turns a block header into a 32-byte number; a block is found when that number is at most the target.
import { scryptSync } from 'node:crypto';
import { SCRYPT } from '../../../chain/rules.js';

export const ALGORITHMS = {
  scrypt: {
    title: 'scrypt',
    network: 'Testnet',
    ready: true,
    note: 'The testnet’s mining method. Memory-hard, runs on any computer.',
    hash: header => scryptSync(header, header, 32, SCRYPT),
  },
  randomx: {
    title: 'RandomX',
    network: 'Mainnet',
    ready: false,
    note: 'Mainnet will use RandomX. It needs a native RandomX library and chain support, so it comes later.',
    hash: () => { throw new Error('RandomX isn’t built into this version yet.'); },
  },
};

export const DEFAULT_ALGORITHM = 'scrypt';

export const describe = () => Object.entries(ALGORITHMS).map(([id, { title, network, ready, note }]) => ({ id, title, network, ready, note }));
