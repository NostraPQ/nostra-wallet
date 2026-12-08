// Mining in the browser, for the website. Same calls as the desktop miner, but slower: it uses web workers.
const HISTORY = 60;
export const WEB_CORES = Math.max(1, (navigator.hardwareConcurrency || 2) - 1);

export class WebMiner {
  constructor(getNode) {
    this.getNode = getNode;
    this.native = false;
    this.workers = []; this.timers = []; this.number = 0; this.counted = 0;
    this.s = { on: false, algorithm: 'scrypt', threads: 1, address: '', speed: 0, history: Array(HISTORY).fill(0), found: [], stale: 0, tries: 0, started: null, error: '', tip: null };
  }
  snapshot() {
    return { ...this.s, history: [...this.s.history], found: [...this.s.found], cores: WEB_CORES,
      algorithms: [{ id: 'scrypt', title: 'scrypt', network: 'Testnet', ready: true, note: 'The testnet’s mining method.' }, { id: 'randomx', title: 'RandomX', network: 'Mainnet', ready: false, note: 'Mainnet will use RandomX. It comes with the desktop app later.' }] };
  }
  async state() { return this.snapshot(); }
  async start({ address, threads, algorithm = 'scrypt' }) {
    if (algorithm !== 'scrypt') throw new Error('The browser runs scrypt alone.');
    if (!/^0x[0-9a-f]{64}$/.test(address ?? '')) throw new Error('Mining needs a Nostra address.');
    await this.stop();
    const count = Math.min(WEB_CORES, Math.max(1, Number(threads) || 1));
    Object.assign(this.s, { on: true, address, threads: count, error: '', started: Date.now(), tries: 0, history: Array(HISTORY).fill(0) });
    this.workers = Array.from({ length: count }, () => {
      const w = new Worker(new URL('./mine-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => ('tries' in data ? (this.counted += data.tries) : this.found(data));
      w.onerror = () => { this.s.error = 'Mining doesn’t work in this browser.'; this.stop(); };
      return w;
    });
    let last = performance.now(); const recent = [];
    this.timers = [
      setInterval(() => this.refresh(), 8000),
      setInterval(async () => { try { const { tip } = await this.getNode().status(); if (tip !== this.s.tip) { this.s.tip = tip; this.refresh(); } } catch { /* shown by refresh */ } }, 2500),
      setInterval(() => {
        const now = performance.now(); recent.push([this.counted, now - last]); if (recent.length > 5) recent.shift();
        this.s.tries += this.counted; this.counted = 0; last = now;
        this.s.speed = (recent.reduce((a, r) => a + r[0], 0) / Math.max(1, recent.reduce((a, r) => a + r[1], 0))) * 1000;
        this.s.history.push(this.s.speed); this.s.history.shift();
      }, 1000),
    ];
    this.refresh();
    return this.snapshot();
  }
  async stop() {
    this.timers.forEach(clearInterval); this.workers.forEach(w => w.terminate());
    this.timers = []; this.workers = []; this.number++;
    Object.assign(this.s, { on: false, speed: 0 });
    return this.snapshot();
  }
  async refresh() {
    const mine = ++this.number;
    try {
      const { header, target } = await this.getNode().work(this.s.address);
      if (!this.s.on || mine !== this.number) return;
      for (const w of this.workers) w.postMessage({ number: mine, header, target });
      this.s.error = '';
    } catch (e) { this.s.error = e.message; }
  }
  async found({ number, header }) {
    if (number !== this.number) return this.refresh();
    try { const { height, id } = await this.getNode().submitWork(header); this.s.found.unshift({ height, id, time: Math.floor(Date.now() / 1000) }); }
    catch { this.s.stale++; }
    this.refresh();
  }
}
