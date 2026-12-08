// The desktop miner. It asks the node for work, shares it out to threads, and sends back any block it finds.
// The node keeps the payments, so only the small header goes back and forth. The miner never sees any keys.
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { ALGORITHMS, DEFAULT_ALGORITHM, describe } from './algorithms.mjs';

const WORK_EVERY = 8_000; // new payments and a fresh time
const TIP_EVERY = 2_000; // checks for a new block, so work on an old one stops quickly
const HISTORY = 60; // seconds of speed kept for the chart

export const CORES = Math.max(1, availableParallelism());

export class Miner {
  constructor({ node, log = () => {} }) {
    this.node = node; // from core/node.js
    this.log = log;
    this.workers = [];
    this.timers = [];
    this.state = { on: false, algorithm: DEFAULT_ALGORITHM, threads: Math.max(1, Math.floor(CORES / 2)), address: '', speed: 0, history: Array(HISTORY).fill(0), found: [], stale: 0, tries: 0, started: null, error: '', tip: null };
    this.number = 0;
    this.counted = 0;
  }

  setNode(node) { this.node = node; if (this.state.on) this.refresh(); }

  snapshot() {
    return { ...this.state, history: [...this.state.history], found: this.state.found.slice(0, 50), cores: CORES, algorithms: describe() };
  }

  start({ address, threads, algorithm = DEFAULT_ALGORITHM }) {
    if (!/^0x[0-9a-f]{64}$/.test(address ?? '')) throw new Error('Mining needs a Nostra address: 0x and 64 characters.');
    const method = ALGORITHMS[algorithm];
    if (!method) throw new Error('Unknown mining method.');
    if (!method.ready) throw new Error(method.note);
    const count = Math.min(CORES, Math.max(1, Number(threads) || 1));
    this.stop();
    Object.assign(this.state, { on: true, address, threads: count, algorithm, error: '', started: Date.now(), speed: 0, tries: 0, history: Array(HISTORY).fill(0) });
    this.workers = Array.from({ length: count }, (_, index) => {
      const worker = new Worker(new URL('./thread.mjs', import.meta.url), { workerData: { algorithm, index } });
      worker.on('message', message => (message.found ? this.found(message) : (this.counted += message.tries)));
      worker.on('error', error => { this.state.error = `A mining thread stopped: ${error.message}`; });
      return worker;
    });
    let last = Date.now();
    const recent = [];
    this.timers = [
      setInterval(() => this.refresh(), WORK_EVERY),
      setInterval(() => this.checkTip(), TIP_EVERY),
      setInterval(() => {
        const now = Date.now();
        recent.push([this.counted, now - last]);
        if (recent.length > 5) recent.shift();
        this.state.tries += this.counted;
        this.counted = 0;
        last = now;
        this.state.speed = (recent.reduce((s, r) => s + r[0], 0) / Math.max(1, recent.reduce((s, r) => s + r[1], 0))) * 1000;
        this.state.history.push(this.state.speed);
        this.state.history.shift();
      }, 1000),
    ];
    this.refresh();
    this.log(`Mining with ${count} thread${count === 1 ? '' : 's'} (${method.title}).`);
    return this.snapshot();
  }

  stop() {
    for (const timer of this.timers) clearInterval(timer);
    for (const worker of this.workers) worker.terminate();
    this.workers = [];
    this.timers = [];
    this.number++;
    if (this.state.on) this.log('Mining stopped.');
    Object.assign(this.state, { on: false, speed: 0 });
    return this.snapshot();
  }

  async checkTip() {
    try {
      const { tip } = await this.node.status();
      if (tip !== this.state.tip) { this.state.tip = tip; this.refresh(); }
    } catch { /* refresh() reports problems */ }
  }

  async refresh() {
    const mine = ++this.number;
    try {
      const { header, target } = await this.node.work(this.state.address);
      if (!this.state.on || mine !== this.number) return;
      for (const worker of this.workers) worker.postMessage({ number: mine, header, target });
      this.state.error = '';
    } catch (error) {
      this.state.error = error.message;
    }
  }

  async found({ number, header }) {
    if (number !== this.number) return this.refresh();
    try {
      const { height, id } = await this.node.submitWork(header);
      this.state.found.unshift({ height, id, time: Math.floor(Date.now() / 1000) });
      this.log(`Found block ${height}.`);
    } catch (error) {
      this.state.stale++; // usually someone else found this block first
      this.state.error = '';
      this.log(`A found block wasn’t taken: ${error.message}`);
    }
    this.refresh();
  }
}
