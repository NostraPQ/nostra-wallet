// One mining thread. It tries numbers in the header's last 8 bytes until the hash is low enough or new work arrives.
import { parentPort, workerData } from 'node:worker_threads';
import { ALGORITHMS } from './algorithms.mjs';

const { algorithm, index } = workerData;
const hash = ALGORITHMS[algorithm].hash;
let job = null;
let tries = 0;
let told = Date.now();

const below = (digest, target) => {
  for (let i = 0; i < 32; i++) if (digest[i] !== target[i]) return digest[i] < target[i];
  return true;
};

parentPort.on('message', message => {
  if (message.stop) { job = null; return; }
  const header = Buffer.from(message.header, 'hex');
  // Each thread starts in its own far-apart range, with a random start so restarts don't repeat work.
  header.writeUInt32BE(((index << 24) ^ (Math.random() * 0x1000000)) >>> 0, header.length - 8);
  job = { number: message.number, header, target: Buffer.from(message.target, 'hex'), nonce: 0 };
  if (!running) loop();
});

let running = false;
function loop() {
  running = true;
  const mine = job;
  if (!mine) { running = false; return; }
  const until = Date.now() + 50; // a short burst, then let new messages in
  while (Date.now() < until && job === mine) {
    mine.header.writeUInt32BE(mine.nonce++ >>> 0, mine.header.length - 4);
    tries++;
    if (below(hash(mine.header), mine.target)) {
      parentPort.postMessage({ found: true, number: mine.number, header: mine.header.toString('hex') });
      job = null;
      break;
    }
  }
  if (Date.now() - told > 500) { parentPort.postMessage({ tries }); tries = 0; told = Date.now(); }
  setImmediate(loop);
}
