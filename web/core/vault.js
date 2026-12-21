// The wallet file: the secret locked with the owner's password, using scrypt and AES-256-GCM.
// The same code runs in the desktop app and in a browser. What's inside:
//   { kind: "phrase", entropy, generation }  a wallet made from 24 words (the usual kind)
//   { kind: "keys",   keys }                 an older wallet file, which only has the two keys
// The address sits outside the lock, so the wallet can show its balance while it's locked.
import { scryptAsync } from '../vendor/hashes/scrypt.js';
import { fromHex, text, toHex } from '../../../chain/bytes.js';

export const VAULT_TYPE = 'nostra-wallet';
export const VAULT_VERSION = 2;
import { KDF, MIN_PASSWORD, passwordProblem } from './password.js';
export { KDF, MIN_PASSWORD, passwordProblem };

async function aesKey(password, salt, params) {
  const raw = await scryptAsync(text(password.normalize('NFKC')), salt, { ...params, dkLen: 32, maxmem: 2 ** 29 });
  try { return await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); } finally { raw.fill(0); } // the key now lives only inside WebCrypto
}


const jsonOut = secret => JSON.stringify(secret, (_, value) => (value instanceof Uint8Array ? toHex(value) : value));

// `network` is the name of the network the file is for (core/networks.js). It is written in the open, next to the
// address, and keeps the file from being used on another network by accident. It is not part of the lock, so the
// terminal wallet reads the same file.
const NETWORK_NAME = /^[a-z0-9][a-z0-9-]{1,39}$/;
export async function lockVault({ address, secret, password, params = KDF, made = Date.now(), network }) {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  if (network !== undefined && (typeof network !== 'string' || !NETWORK_NAME.test(network))) throw new Error('That isn’t a network name.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const label = text(`${VAULT_TYPE} v${VAULT_VERSION} ${address}`); // the address can't be swapped without the password failing
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label }, await aesKey(password, salt, params), text(jsonOut(secret)));
  return {
    type: VAULT_TYPE, version: VAULT_VERSION, address, made, ...(network ? { network } : {}),
    kdf: { name: 'scrypt', N: params.N, r: params.r, p: params.p, salt: toHex(salt) },
    cipher: { name: 'aes-256-gcm', iv: toHex(iv) },
    data: toHex(new Uint8Array(data)),
  };
}

export function readVault(vault) {
  if (typeof vault === 'string') {
    try { vault = JSON.parse(vault); } catch { throw new Error('This isn’t a Nostra wallet file.'); }
  }
  if (vault?.type !== VAULT_TYPE || vault.version !== VAULT_VERSION || vault.kdf?.name !== 'scrypt' || vault.cipher?.name !== 'aes-256-gcm') {
    throw new Error('This isn’t a Nostra wallet file this version can read.');
  }
  if (!/^0x[0-9a-f]{64}$/.test(vault.address)) throw new Error('This wallet file has a damaged address.');
  if ('network' in vault && (typeof vault.network !== 'string' || !NETWORK_NAME.test(vault.network))) throw new Error('This wallet file has a damaged network name.');
  const { N, r, p } = vault.kdf;
  if (![N, r, p].every(Number.isInteger) || N < 2 ** 14 || N > 2 ** 20 || (N & (N - 1)) || r < 1 || r > 16 || p < 1 || p > 4 || 128 * r * (N + p + 1) > 2 ** 29) {
    throw new Error('This wallet file asks for settings this app won’t use.');
  }
  const hex = (v, bytes) => typeof v === 'string' && /^(?:[0-9a-f]{2})+$/.test(v) && (!bytes || v.length === bytes * 2);
  if (!hex(vault.kdf.salt, 16) || !hex(vault.cipher.iv, 12) || !hex(vault.data)) throw new Error('This wallet file is damaged: part of it is missing or changed.');
  return vault;
}

export async function openVault(vault, password) {
  vault = readVault(vault);
  const { N, r, p, salt } = vault.kdf;
  const key = await aesKey(password, fromHex(salt, 16), { N, r, p });
  let plain;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromHex(vault.cipher.iv, 12), additionalData: text(`${VAULT_TYPE} v${VAULT_VERSION} ${vault.address}`) }, key, fromHex(vault.data));
  } catch {
    throw new Error('The password is wrong, or the wallet file is damaged.');
  }
  const secret = JSON.parse(new TextDecoder().decode(plain));
  new Uint8Array(plain).fill(0); // the opened bytes aren't needed again
  // Only the fields the wallet uses are passed on: whatever else a crafted file holds goes no further.
  if (secret.kind === 'phrase') return { kind: 'phrase', entropy: fromHex(secret.entropy, 32), generation: secret.generation };
  if (secret.kind === 'keys') {
    const keys = JSON.parse(JSON.stringify(secret.keys), (name, value) => (name === 'publicKey' || name === 'secretKey' ? fromHex(value) : value));
    return { kind: 'keys', keys };
  }
  throw new Error('This wallet file holds something this version can’t read.');
}
