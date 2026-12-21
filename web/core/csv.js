// History as a CSV file, for spreadsheets and tax tools. Amounts are in coins with 8 decimals.
import { coins, cutText, plainText } from './money.js';

const cell = v => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stops spreadsheets from running a cell as a formula
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const plain = units => coins(units).replaceAll(',', '').replace('−', '-');

// mined: blocks this address mined ({ height, id, time, reward }), listed as type "mined" with the block id in the id column.
// credits: what the bridge's reserve paid in ({ lock, nUnits, paidAtBlock, paidAtTime, robinhoodTx }), type "bridge"; they
// have no payment id, so the id column holds the lock's transaction on Robinhood Chain.
export function paymentsCsv(payments, me, labels = {}, mined = [], credits = []) {
  const rows = [['time (UTC)', 'type', 'from', 'to', 'amount', 'fee', 'status', 'block', 'payment id', 'label']];
  const body = [];
  for (const p of payments) {
    const out = p.from === me;
    body.push([p.time ?? Infinity, [p.time ? new Date(p.time * 1000).toISOString() : '', p.kind === 'keyChange' ? 'key change' : out ? 'sent' : 'received', p.from, p.to, plain(p.amount), out ? plain(p.fee) : '0', p.height ? 'in a block' : 'waiting', p.height || '', `0x${p.id}`, labels[p.id] ?? '']]);
  }
  for (const b of mined) {
    body.push([b.time ?? 0, [b.time ? new Date(b.time * 1000).toISOString() : '', 'mined', 'block reward', me, plain(b.reward ?? 0), '0', 'in a block', b.height, `0x${b.id}`, labels[b.id] ?? '']]);
  }
  for (const c of credits) {
    body.push([c.paidAtTime ?? 0, [c.paidAtTime ? new Date(c.paidAtTime * 1000).toISOString() : '', 'bridge', `bridge lock ${c.lock}`, me, plain(c.nUnits), '0', 'in a block', c.paidAtBlock, c.robinhoodTx ? `robinhood ${c.robinhoodTx}` : '', '']]);
  }
  if (mined.length || credits.length) body.sort((x, y) => y[0] - x[0]); // newest first, as History shows them
  return `${[...rows, ...body.map(r => r[1])].map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

// Search and filters for the history list.
export function filterPayments(payments, me, { kind = 'all', text = '', labels = {}, who = () => '' } = {}) {
  let q = String(text).trim().toLowerCase().replace(/^0x(?=[0-9a-f]{6,}$)/, '').replace(/^[-−+](?=[\d.])/, '');
  if (/^[\d,.]+$/.test(q)) q = q.replace(/,/g, ''); // 2,446 is block 2446
  return payments.filter(p => {
    const out = p.from === me;
    if (kind === 'in' && out) return false;
    if (kind === 'out' && !out) return false;
    if (kind === 'waiting' && p.height) return false;
    if (kind === 'labelled' && !labels[p.id]) return false;
    if (!q) return true;
    return [p.id, p.from, p.to, labels[p.id] ?? '', plain(p.amount), p.height ?? '', who(p.from) ?? '', who(p.to) ?? ''].some(v => String(v).toLowerCase().includes(q));
  });
}

export const cleanLabel = label => cutText(plainText(label).replace(/[<>]/g, '').replace(/ {2,}/g, ' ').trim(), 60);
