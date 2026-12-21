// Amounts, addresses and payment links. Amounts are whole numbers of the smallest unit: 100,000,000 make a coin.
export const UNIT = 100_000_000n;

export function coins(units, digits = 8) {
  const v = BigInt(units), size = v < 0n ? -v : v;
  const whole = size / UNIT, part = String(size % UNIT).padStart(8, '0').slice(0, digits).replace(/0+$/, '');
  if (!whole && !part && size) return `<${(10 ** -digits).toFixed(digits)}`;
  return `${v < 0n ? '−' : ''}${whole.toLocaleString('en-US')}${part ? `.${part}` : ''}`;
}

// A comma is read only as a thousands separator (1,250.5). Anything else with a comma ("1,5") is refused, never
// guessed: dropping the comma would turn 1,5 into 15.
const THOUSANDS = /^\d{1,3}(,\d{3})+(\.\d+)?$/;
const plain = input => { const s = String(input ?? '').trim(); return s.includes(',') ? (THOUSANDS.test(s) ? s.replaceAll(',', '') : null) : s; };

export function toUnits(input) {
  const s = plain(input);
  const m = s === null ? null : /^0*(\d{0,11})(?:\.(\d{0,8}))?$/.exec(s);
  return m && (m[1] || m[2]) ? BigInt(m[1] || 0) * UNIT + BigInt((m[2] ?? '').padEnd(8, '0')) : null;
}

// Returns '' when the amount can be read and is above zero, or a sentence saying what to fix.
export function amountProblem(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return 'Enter an amount, like 1.5.';
  if (/^[-−–]/.test(raw)) return 'Amounts can’t be negative.';
  const s = plain(raw);
  if (s === null) return 'Use a dot for decimals, like 1.5.';
  if (!/^\d*(\.\d*)?$/.test(s) || s === '.') return 'Write the amount as a number, like 1.5.';
  const [whole, part = ''] = s.split('.');
  if (part.length > 8) return 'Up to 8 decimals, like 0.00000001.';
  if (whole.replace(/^0+/, '').length > 11) return 'Too large. Amounts go up to 99,999,999,999.';
  const units = toUnits(s);
  if (!units) return 'Enter an amount above zero, like 1.5.';
  return '';
}

const ADDRESS = /^0x[0-9a-f]{64}$/;
const ETHEREUM = /^0x[0-9a-fA-F]{40}$/;

// Returns '' when the address is fine, or a sentence saying what's wrong.
export function addressProblem(input) {
  const a = String(input ?? '').trim();
  if (!a) return 'Enter an address.';
  if (ETHEREUM.test(a)) return 'This is an Ethereum address (0x and 40 characters). Nostra addresses have 64 characters after 0x, and Ethereum wallets can’t sign Nostra payments, so the coins would be lost.';
  if (/^0x[0-9A-F]{64}$/i.test(a) && !ADDRESS.test(a)) return 'Nostra addresses are written in lowercase. Check it was copied exactly.';
  if (!ADDRESS.test(a)) return 'This isn’t a Nostra address. It should be 0x and 64 more characters (0–9 and a–f).';
  return '';
}
export const isAddress = a => !addressProblem(a);

// Payment requests. nostra:0x…?amount=1.5&note=Lunch — what the QR code holds when an amount or a note is asked for.
// Browsers only let websites open links that start with web+, so web+nostra: is read the same way.
export const NOTE_MAX = 140;
export const cleanNote = note => String(note ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, NOTE_MAX);
// `network` ('mainnet' or 'testnet'): the one the coins are asked on. The same address is good on both, so a request says
// which. Older wallets and the command line read the link as before.
export function paymentLink(address, amount, note = '', network = '') {
  if (!isAddress(address)) throw new Error(addressProblem(address));
  const units = amount ? toUnits(amount) : null, n = cleanNote(note);
  const q = [units ? `amount=${coins(units).replaceAll(',', '')}` : '', n ? `note=${encodeURIComponent(n)}` : ''].filter(Boolean).join('&');
  return q ? `nostra:${address}?${q}${LINK_NETWORKS.includes(network) ? `&network=${network}` : ''}` : address;
}

const LINK_NETWORKS = ['mainnet', 'testnet'];
export function readLink(input) {
  const s = String(input ?? '').trim();
  const m = /^(?:(?:web\+)?nostra:(?:\/\/)?)?(0x[0-9a-f]{64})(?:\?(.*))?$/.exec(s);
  if (!m) return null;
  const q = new URLSearchParams(m[2] ?? ''), amount = q.get('amount') ?? '';
  if (amount && toUnits(amount) === null) return null;
  const note = cleanNote(q.get('note')), network = q.get('network') ?? '';
  if (network && !LINK_NETWORKS.includes(network)) return null; // for a network this wallet doesn't know: not read as one for this network
  return { address: m[1], amount, ...(note && { note }), ...(network && { network }) };
}

// 0x1a2b 3c4d …: an address in groups of four, so it can be read aloud and compared.
export const groups = address => { const a = String(address ?? ''); return a.startsWith('0x') ? `0x ${a.slice(2).match(/.{1,4}/g).join(' ')}` : a; };

export const cut = (s, a = 8, b = 6) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
