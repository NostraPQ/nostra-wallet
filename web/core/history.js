// Numbers for the portfolio charts, worked out from what the node says about one account.
// The node lists an account's newest 50 payments, so older ones don't appear in the day charts.
const DAY = 86_400;

export function dayKey(time) {
  return Math.floor(time / DAY) * DAY;
}

// The last `days` days, oldest first, with payments in and out and fees paid each day.
export function byDay(account, { days = 14, now = Date.now() / 1000 } = {}) {
  const today = dayKey(now);
  const list = Array.from({ length: days }, (_, i) => ({ day: today - (days - 1 - i) * DAY, in: 0, out: 0, received: 0n, sent: 0n, fees: 0n }));
  const at = new Map(list.map(d => [d.day, d]));
  for (const p of account.payments ?? []) {
    if (!p.time) continue;
    const d = at.get(dayKey(p.time));
    if (!d) continue;
    if (p.kind === 'keyChange') { d.fees += BigInt(p.fee); continue; } // it moves no coins: only its fee counts
    if (p.from === account.address) { d.out++; d.sent += BigInt(p.amount); d.fees += BigInt(p.fee); }
    if (p.to === account.address) { d.in++; d.received += BigInt(p.amount); }
  }
  return list;
}

// What the listed payments add up to. One still waiting for a block hasn't arrived and hasn't left yet: it counts once it is in one.
export function totals(account, reward = 10n * 100_000_000n) {
  let sent = 0n, received = 0n, fees = 0n, outCount = 0, inCount = 0;
  for (const p of account.payments ?? []) {
    if (!p.height) continue;
    if (p.kind === 'keyChange') { fees += BigInt(p.fee); continue; }
    if (p.from === account.address) { sent += BigInt(p.amount); fees += BigInt(p.fee); outCount++; }
    if (p.to === account.address) { received += BigInt(p.amount); inCount++; }
  }
  const mined = (account.mined?.blocks ?? []).reduce((sum, b) => sum + BigInt(b.reward ?? reward), 0n);
  return { sent, received, fees, outCount, inCount, minedBlocks: account.mined?.count ?? 0, minedListed: mined };
}

// Running fees paid, oldest first, for a line chart.
export function feeSeries(account) {
  let total = 0n;
  const points = (account.payments ?? [])
    .filter(p => p.from === account.address && p.time)
    .sort((a, b) => a.time - b.time)
    .map(p => ({ t: p.time, v: Number((total += BigInt(p.fee))) / 1e8 }));
  return points.length ? [{ t: points[0].t - 60, v: 0 }, ...points] : []; // starts from nothing paid
}

export const balanceSeries = account => (account.balances ?? []).map(b => ({ t: b.time, v: Number(b.balance) / 1e8 }));

// Payments still waiting take their amount and fee out of what can be spent.
export function spendable(account) {
  return (account.payments ?? [])
    .filter(p => !p.height && p.from === account.address)
    .reduce((left, p) => left - BigInt(p.amount) - BigInt(p.fee), BigInt(account.spendable ?? 0));
}
