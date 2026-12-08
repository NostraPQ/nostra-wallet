// One browser mining thread, using the chain's own scrypt written for browsers.
import { fromHex } from '/chain/bytes.js';
import { scrypt } from '/chain/scrypt.js';

let job = null, busy = false, tries = 0, told = performance.now();
const below = (d, t) => { for (let i = 0; i < 32; i++) if (d[i] !== t[i]) return d[i] < t[i]; return true; };

onmessage = ({ data }) => {
  const header = fromHex(data.header);
  new DataView(header.buffer).setUint32(header.length - 8, (Math.random() * 2 ** 32) >>> 0);
  job = { number: data.number, header, target: fromHex(data.target), nonce: 0 };
  if (!busy) work();
};

async function work() {
  busy = true;
  while (job) {
    const mine = job, view = new DataView(mine.header.buffer);
    for (let i = 0; i < 4 && job === mine; i++) {
      view.setUint32(mine.header.length - 4, mine.nonce++ >>> 0); tries++;
      if (below(scrypt(mine.header), mine.target)) { postMessage({ number: mine.number, header: Array.from(mine.header, b => b.toString(16).padStart(2, '0')).join('') }); job = null; }
    }
    if (performance.now() - told > 500) { postMessage({ tries }); tries = 0; told = performance.now(); }
    await new Promise(go => setTimeout(go)); // lets new work arrive
  }
  busy = false;
}
