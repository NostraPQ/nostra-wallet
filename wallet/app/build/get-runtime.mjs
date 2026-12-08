// Fetches the Node.js runtime that the desktop downloads carry, once, into wallet/app/.runtime/.
//   node wallet/app/build/get-runtime.mjs            fetch what is missing, check every file
//   node wallet/app/build/get-runtime.mjs --check    fetch nothing; say whether the runtime is here and right
// The files come from nodejs.org only, and each one must match the SHA-256 written in runtime.json or it is thrown
// away. This is the only step of the build that uses the internet; pack.sh itself downloads nothing.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const HERE = import.meta.dirname, APP = path.resolve(HERE, '..');
const pin = JSON.parse(await readFile(path.join(HERE, 'runtime.json'), 'utf8'));
const ROOT = path.join(APP, '.runtime', `v${pin.version}`), KEPT = path.join(ROOT, 'downloads');
const CHECK = process.argv.includes('--check');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
if (!pin.from.startsWith('https://nodejs.org/dist/')) throw new Error('runtime.json: the runtime may only come from nodejs.org.');

let missing = 0;
async function download(file) {
  const kept = path.join(KEPT, file.name.replaceAll('/', '_'));
  if (existsSync(kept)) { const bytes = await readFile(kept); if (sha(bytes) === file.sha256) return kept; await rm(kept); }
  if (CHECK) { missing++; console.log(`missing: ${file.name}`); return null; }
  console.log(`fetching ${pin.from}${file.name}`);
  const r = await fetch(pin.from + file.name);
  if (!r.ok) throw new Error(`${file.name}: nodejs.org answered ${r.status}.`);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (sha(bytes) !== file.sha256) throw new Error(`${file.name}: the download doesn't match its SHA-256 in runtime.json. Nothing was kept.`);
  await mkdir(KEPT, { recursive: true }); await writeFile(kept, bytes);
  console.log(`  ok, ${(bytes.length / 1e6).toFixed(1)} MB, sha256 matches`);
  return kept;
}
async function place(file, kept) {
  const to = path.join(ROOT, file.as); await mkdir(path.dirname(to), { recursive: true });
  // one file out of the archive, written straight to its place (nothing else is unpacked)
  const bytes = file.takes ? execFileSync('tar', ['-xzOf', kept, file.takes], { maxBuffer: 400 * 1024 * 1024 }) : await readFile(kept);
  if (!existsSync(to) || sha(await readFile(to)) !== sha(bytes)) await writeFile(to, bytes);
  if (!to.endsWith('.txt')) await chmod(to, 0o755);
}
for (const file of pin.files) { const kept = await download(file); if (kept) await place(file, kept); }
if (!missing) { const kept = await download(pin.files.find(f => f.name === pin.licence.name)); await place(pin.licence, kept); }
if (missing) { console.log(`The runtime is NOT complete (${missing} missing). Run: node wallet/app/build/get-runtime.mjs`); process.exit(1); }
console.log(`Node.js ${pin.version} runtime is ready in ${path.relative(APP, ROOT)} (Mac arm64 + x64, Windows x64).`);
