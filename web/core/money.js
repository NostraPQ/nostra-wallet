// Amounts, addresses and payment links. Amounts are whole numbers of the smallest unit: 100,000,000 make a coin.
export const UNIT = 100_000_000n;

export function coins(units, digits = 8) {
  const v = BigInt(units), size = v < 0n ? -v : v;
  const whole = size / UNIT, part = String(size % UNIT).padStart(8, '0').slice(0, digits).replace(/0+$/, '');
  if (!whole && !part && size) return `<${(10 ** -digits).toFixed(digits)}`;
  return `${v < 0n ? '−' : ''}${whole.toLocaleString('en-US')}${part ? `.${part}` : ''}`;
}

// A comma is read only as a thousands separator (1,250.5). Anything else with a comma ("1,5", and "0,500", which is half a
// coin written the other way) is refused, never guessed: dropping the comma would turn 1,5 into 15 and 0,500 into 500.
// "1,500" alone can mean either, so it is asked about; "1,500.5" and "1,234,567" can't.
const THOUSANDS = /^[1-9]\d{0,2}(?:(?:,\d{3})+\.\d+|(?:,\d{3}){2,})$/, EITHER = /^([1-9]\d{0,2}),(\d{3})$/;
const plain = input => { const s = String(input ?? '').trim(); return s.includes(',') ? (THOUSANDS.test(s) ? s.replaceAll(',', '') : null) : s; };

export function toUnits(input) {
  const s = plain(input);
  const m = s === null ? null : /^0*(\d{0,11})(?:\.(\d{0,8}))?$/.exec(s);
  return m && (m[1] || m[2]) ? BigInt(m[1] || 0) * UNIT + BigInt((m[2] ?? '').padEnd(8, '0')) : null;
}

// Returns '' when the amount can be read and is above zero, or a sentence saying what to fix.
// `typed`: the comma was typed on keys that may have no dot, so three decimals are shown with a fourth: "1,2340" can only mean one thing.
export function amountProblem(input, typed = false) {
  const raw = String(input ?? '').trim();
  if (!raw) return 'Enter an amount, like 1.5.';
  if (/^[-−–]/.test(raw)) return 'Amounts can’t be negative.';
  const either = EITHER.exec(raw);
  if (either) return `“${raw}” can be read two ways. Write ${either[1]}${either[2]} or ${either[1]}.${either[2].replace(/0+$/, '').padEnd(1, '0').replace(/^...$/, typed ? '$&0' : '$&')}.`;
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
// Without the characters that turn text around or can't be seen: a note must read as it was written.
export const plainText = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
// Whole characters, so an emoji is never cut in half.
export const cutText = (s, most) => { let out = ''; for (const c of s) { if (out.length + c.length > most) break; out += c; } return out; };
export const cleanNote = note => cutText(plainText(note).trim(), NOTE_MAX);
// `network` ('mainnet' or 'testnet'): the one the coins are asked on. The same address is good on both, so a request says
// which. It stands first: a terminal cuts a link at the first "&", and the network must not be what is lost. Older wallets and
// the command line read the link as before, in any order.
export function paymentLink(address, amount, note = '', network = '') {
  if (!isAddress(address)) throw new Error(addressProblem(address));
  const units = amount ? toUnits(amount) : null, n = cleanNote(note);
  const q = [LINK_NETWORKS.includes(network) ? `network=${network}` : '', units ? `amount=${coins(units).replaceAll(',', '')}` : '', n ? `note=${encodeURIComponent(n)}` : ''].filter(Boolean).join('&');
  return units || n ? `nostra:${address}?${q}` : address;
}

const LINK_NETWORKS = ['mainnet', 'testnet'];
export function readLink(input) {
  const s = String(input ?? '').trim();
  // The scheme in any case (RFC 3986, 3.1), and the address too: it is kept in lower case, as Send does with a typed one.
  const m = /^(?:(?:web\+)?nostra:(?:\/\/)?)?(0x[0-9a-f]{64})(?:\?(.*))?$/i.exec(s);
  if (!m) return null;
  // The terminal wallet's checks: a link cut off at "?" or "network=" lost its network, and one that names a network or an amount
  // twice can be read two ways. Neither is filled in.
  const q = new URLSearchParams(m[2] ?? ''), names = [...q.keys()].map(k => k.toLowerCase().replace(/^amp;/, ''));
  if (m[2] === '' || q.get('network') === '' || ['network', 'amount'].some(k => names.filter(n => n === k).length > 1 || (names.includes(k) && !q.has(k)))) return null;
  const amount = q.get('amount') ?? '';
  // A bad amount doesn't make the link unreadable: the address is filled in and the amount's own problem is said.
  const bad = amount && toUnits(amount) === null ? amountProblem(amount) || 'That amount can’t be read. Write it as a number, like 1.5.' : '';
  const note = cleanNote(q.get('note')), network = (q.get('network') ?? '').toLowerCase();
  if (network && !LINK_NETWORKS.includes(network)) return null; // for a network this wallet doesn't know: not read as one for this network
  return { address: m[1].toLowerCase(), amount: bad ? '' : amount, ...(bad && { amountProblem: bad }), ...(note && { note }), ...(network && { network }) };
}

// 0x1a2b 3c4d …: an address in groups of four, so it can be read aloud and compared.
export const groups = address => { const a = String(address ?? ''); return a.startsWith('0x') ? `0x ${a.slice(2).match(/.{1,4}/g).join(' ')}` : a; };

export const cut = (s, a = 8, b = 6) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
