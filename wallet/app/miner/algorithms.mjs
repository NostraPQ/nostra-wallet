// Mining methods the desktop miner can use. Add a new one here and the miner and the screen pick it up.
// Each method turns a block header into a 32-byte number; a block is found when that number is at most the target.
import { scryptSync } from 'node:crypto';
import { SCRYPT } from '../../../chain/rules.js';

export const ALGORITHMS = {
  scrypt: {
    title: 'scrypt',
    network: 'The mainnet, up to block 17,179',
    ready: true,
    note: 'Mining uses scrypt up to mainnet block 17,179 and testnet block 16,099, then RandomX, which this miner can’t mine.',
    hash: header => scryptSync(header, header, 32, SCRYPT),
  },
};

export const DEFAULT_ALGORITHM = 'scrypt';

export const describe = () => Object.entries(ALGORITHMS).map(([id, { title, network, ready, note }]) => ({ id, title, network, ready, note }));
