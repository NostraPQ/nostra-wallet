// Compares this folder's web/ with the wallet that is online, byte for byte.
//   node compare.mjs                     every file against https://wallet.nostra.sh
//   node compare.mjs --site <address>    another copy of the wallet
// Needs Node.js 22 or later and nothing else. It only downloads the public files; it sends nothing about you.
// Exit code 0: every file is the same. 1: something differs, is missing, or couldn't be fetched.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const at = process.argv.indexOf('--site');
const SITE = (at > 0 ? process.argv[at + 1] : 'https://wallet.nostra.sh').replace(/\/+$/, '');
const WEB = path.join(import.meta.dirname, 'web');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const urlOf = file => `${SITE}/${file === 'index.html' ? '' : file.split('/').map(encodeURIComponent).join('/')}`;

async function get(url) {
  for (let left = 3; ; left--) {
    try {
      const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
      if (r.status >= 500 && left > 1) throw new Error(`status ${r.status}`);
      return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) };
    } catch (e) {
      if (left <= 1) return { status: 0, why: e.message };
      await new Promise(done => setTimeout(done, 1000));
    }
  }
}

const files = (await readdir(WEB, { recursive: true, withFileTypes: true }))
  .filter(f => f.isFile() && f.name !== '.DS_Store')
  .map(f => path.relative(WEB, path.join(f.parentPath, f.name)).split(path.sep).join('/')).sort();

let same = 0;
const wrong = [], waiting = [...files];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let file; (file = waiting.shift());) {
    const here = await readFile(path.join(WEB, file)), there = await get(urlOf(file));
    if (there.status === 200 && here.equals(there.bytes)) same++;
    else wrong.push(there.status === 200 ? `${file}\n    here    ${sha(here)}\n    online  ${sha(there.bytes)}` : `${file}\n    not fetched: ${there.why ?? `status ${there.status}`}`);
  }
}));

// The other way round: every script the online page names must be in this folder too.
const page = await get(`${SITE}/`);
const named = page.status === 200 ? [...new Set([...page.bytes.toString('utf8').matchAll(/"\/([\w./-]+\.js)(?:\?v=\w+)?"/g)].map(m => m[1]))] : [];
for (const file of named.filter(f => !files.includes(f))) {
  if ((await get(urlOf(file))).status === 200) wrong.push(`${file}\n    online, but not in this folder`);
}

console.log(`${same} of ${files.length} files in web/ are the same as on ${SITE}`);
if (page.status !== 200) wrong.push(`the page itself couldn't be read: ${page.why ?? `status ${page.status}`}`);
if (wrong.length) { console.log(`\nNot the same:\n${wrong.sort().map(w => `  ${w}`).join('\n')}`); process.exit(1); }
console.log('All the same, and every script that is online is here too.');
