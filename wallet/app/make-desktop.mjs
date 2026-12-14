// Makes the desktop wallet from the website wallet. The website wallet is the one that's edited; this copies it.
//   node wallet/app/make-desktop.mjs            copy the website wallet in, then check
//   node wallet/app/make-desktop.mjs --check    change nothing; say whether the desktop copy is up to date (exit 1 if not)
//   --from <folder>                             the website wallet (default: web)
// Safe to run again and again: everything it writes comes from the website wallet's files as they are now.
//
// What it does:
//   1. ui/, core/ and vendor/ become exact copies of the website wallet's (files gone there are removed here).
//   2. ui/index.html is the website's page without its website-only parts (the integrity list, preloads, manifest),
//      and with the app's name alone as its title.
//   3. ui/js/idb.js becomes desktop/idb.js, which keeps wallets as files; the website's own is kept as idb-web.js.
//   4. ui/js/host.js: the wallet list works as on the website; only the app parts (settings, miner, hello) differ.
//   5. chain/ and clavis/vendor/ in the project are compared with the copies the website serves.
// What stays desktop-only and is never touched: start.mjs, miner/, desktop/, build/, test/, pack.sh, ui/lab/.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const APP = import.meta.dirname, PROJECT = path.resolve(APP, '..', '..');
const args = process.argv.slice(2), CHECK = args.includes('--check');
const fromAt = args.indexOf('--from');
const WEB = path.resolve(fromAt >= 0 ? args[fromAt + 1] : path.join(PROJECT, 'web'));
const NOTE = path.join(APP, 'ui', '.from-web.json'); // names starting with a dot are never served

class Stop extends Error {}
const need = (ok, message) => { if (!ok) throw new Stop(message); };
const sha = data => createHash('sha256').update(data).digest('hex');
const once = (text, find, what) => {
  const n = typeof find === 'string' ? text.split(find).length - 1 : [...text.matchAll(new RegExp(find.source, find.flags.replace('g', '') + 'g'))].length;
  need(n === 1, `${what}: expected to find it once, found it ${n} times. The website wallet changed shape here; update make-desktop.mjs.`);
};

// ---- the page ----
function desktopPage(html) {
  once(html, '<meta name="nostra-mode" content="web">', 'index.html, the mode tag');
  const out = html
    .replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '')
    .replace(/<link rel="modulepreload"[^>]*>\n?/g, '')
    .replace(/<link rel="manifest"[^>]*>\n?/g, '')
    .replace(/\s+integrity="[^"]*"/g, '')
    // The app's window shows the page title as its own title: there it is the app's name, without the website's line.
    .replace(/<title>[^<]*<\/title>/, '<title>Nostra Wallet</title>');
  once(out, '<title>Nostra Wallet</title>', 'index.html, the title');
  need(!/integrity=|importmap|modulepreload/.test(out), 'index.html: an integrity value, import map or preload is still there.');
  // start.mjs looks for these exact tags (website mode adds the integrity values back from the files as they are).
  for (const tag of ['<link rel="stylesheet" href="ui/style.css">', '<link rel="stylesheet" href="ui/kit.css">', '<script type="module" src="ui/js/app.js"></script>']) once(out, tag, `index.html, ${tag}`);
  return out;
}

// ---- host.js ----
// The website's host.js has a small one-wallet desktop part and a full website part with the wallet list. The
// desktop app uses the full part (its storage calls land in files through idb.js) and overrides only what belongs
// to the app. When the website's host.js carries the marker below, it is already in this shape and is copied as is.
const READY = '// desktop-ready';
const HEAD = /export const host = DESKTOP \? \{\n[\s\S]*?\n\} : \{\n/;
const TAIL = 'if (!DESKTOP) host.miner = new WebMiner(() => node);';
const APP_PARTS = `// Desktop app (written by make-desktop.mjs): the wallet list below is the website's, kept as files by idb.js.
// Only these parts belong to the app itself.
const desktopParts = {
  kind: 'desktop',
  hello: () => local('hello'),
  settings: () => local('settings'),
  saveSettings: s => local('settings', 'PUT', s),
  chooseNetwork: id => local('network', 'PUT', { id }),
  miner: {
    native: true,
    state: () => local('miner'),
    start: o => local('miner/start', 'POST', o),
    stop: () => local('miner/stop', 'POST'),
  },
};
export const host = {
`;
function desktopHost(js) {
  if (js.includes(READY)) return js;
  once(js, HEAD, 'host.js, the start of the host object');
  once(js, TAIL, 'host.js, the website miner line');
  for (const word of ['async function local(', 'multi: true', 'addWallet,', 'removeWallet,', 'useWallet:', 'renameWallet:', 'loadVault:', 'saveVault:', 'removeVault:', 'data:', 'saveData:']) need(js.includes(word), `host.js: “${word}” is gone. The website wallet changed shape here; update make-desktop.mjs.`);
  return js.replace(HEAD, APP_PARTS).replace(TAIL, `${TAIL}\nif (DESKTOP) Object.assign(host, desktopParts);`);
}

// ---- what the desktop copy should hold ----
const SKIP = name => name.startsWith('.') || name === 'lab' || name === 'node_modules';
async function tree(dir, base = dir, out = new Map()) {
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (SKIP(e.name)) continue;
    const file = path.join(dir, e.name);
    if (e.isDirectory()) await tree(file, base, out); else if (e.isFile()) out.set(path.relative(base, file).split(path.sep).join('/'), file);
  }
  return out;
}

async function wanted() {
  need(existsSync(path.join(WEB, 'index.html')) && existsSync(path.join(WEB, 'ui', 'js', 'host.js')), `No website wallet at ${WEB}.`);
  const files = new Map(); // desktop path (under wallet/app) -> bytes
  for (const root of ['ui', 'core', 'vendor']) for (const [rel, file] of await tree(path.join(WEB, root))) files.set(`${root}/${rel}`, await readFile(file));
  need(!files.has('ui/js/idb-web.js'), 'The website wallet now has its own ui/js/idb-web.js; pick another name in make-desktop.mjs.');
  files.set('ui/index.html', Buffer.from(desktopPage(await readFile(path.join(WEB, 'index.html'), 'utf8'))));
  files.set('ui/js/idb-web.js', files.get('ui/js/idb.js'));
  files.set('ui/js/idb.js', await readFile(path.join(APP, 'desktop', 'idb.js')));
  files.set('ui/js/host.js', Buffer.from(desktopHost(files.get('ui/js/host.js').toString('utf8'))));
  // The offline helper the website registers is its top sw.js. Website mode (start.mjs --web) serves
  // this copy as /sw.js, so it is always the website's own, never an older one.
  need(!files.has('ui/sw.js'), 'The website wallet has a ui/sw.js again; its offline helper is the top sw.js only.');
  files.set('ui/sw.js', await readFile(path.join(WEB, 'sw.js')));
  // Licence notes for the copied hashing code stay in the desktop download.
  const licence = path.join(APP, 'vendor', 'hashes', 'LICENSE');
  if (!files.has('vendor/hashes/LICENSE') && existsSync(licence)) files.set('vendor/hashes/LICENSE', await readFile(licence));
  return files;
}

// The node and signature code are served from the project's own chain folders and clavis/vendor/. The website carries
// copies of the files it needs: they must be the same, or the two wallets would sign or check differently. Its chain/
// is a copy of one whole folder: the testnet's chain/ until the mainnet opens, then the mainnet release's folder
// (start.mjs MAINNET_CHAIN), never a mix.
async function sharedCode() {
  const main = (await readFile(path.join(APP, 'start.mjs'), 'utf8')).match(/^const MAINNET_CHAIN = '([^']+)';/m)?.[1];
  const differs = async (root, here) => {
    const out = [];
    for (const [rel, file] of await tree(path.join(WEB, root))) {
      if (!rel.endsWith('.js')) continue;
      const mine = await readFile(path.join(here, rel)).catch(() => null);
      if (!mine || !mine.equals(await readFile(file))) out.push(`${root}/${rel}`);
    }
    return out;
  };
  const chains = [];
  for (const name of new Set(['chain', main].filter(Boolean))) chains.push(await differs('chain', path.join(PROJECT, name)));
  const chain = chains.reduce((best, d) => (d.length < best.length ? d : best));
  return [...chain, ...(await differs('clavis/vendor', path.join(PROJECT, 'clavis', 'vendor')))];
}

try {
  const files = await wanted();
  const now = new Map();
  for (const root of ['ui', 'core', 'vendor']) for (const [rel, file] of await tree(path.join(APP, root))) now.set(`${root}/${rel}`, file);
  const changed = [], extra = [];
  for (const [rel, bytes] of files) { const old = now.has(rel) ? await readFile(now.get(rel)) : null; if (!old || !old.equals(bytes)) changed.push(rel); }
  for (const rel of now.keys()) if (!files.has(rel)) extra.push(rel);
  const differs = await sharedCode();
  const note = { from: path.relative(PROJECT, WEB).split(path.sep).join('/'), files: files.size, sum: sha([...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([rel, bytes]) => `${rel} ${sha(bytes)}`).join('\n')) };

  if (CHECK) {
    for (const rel of changed) console.log(`out of date: ${rel}`);
    for (const rel of extra) console.log(`no longer in the website wallet: ${rel}`);
    for (const rel of differs) console.log(`differs from the project's own copy: ${rel}`);
    if (changed.length || extra.length || differs.length) { console.log('The desktop copy is NOT up to date. Run: node wallet/app/make-desktop.mjs'); process.exit(1); }
    console.log(`The desktop copy matches the website wallet (${files.size} files, ${note.sum.slice(0, 12)}).`);
  } else {
    for (const rel of changed) { const to = path.join(APP, rel); await mkdir(path.dirname(to), { recursive: true }); await writeFile(to, files.get(rel)); }
    for (const rel of extra) await rm(path.join(APP, rel));
    await writeFile(NOTE, JSON.stringify(note, null, 2) + '\n');
    console.log(`Desktop wallet made from ${note.from}: ${files.size} files, ${changed.length} written, ${extra.length} removed (${note.sum.slice(0, 12)}).`);
    for (const rel of [...changed, ...extra.map(r => `removed ${r}`)].slice(0, 40)) console.log(`  ${rel}`);
    if (changed.length + extra.length > 40) console.log(`  … and ${changed.length + extra.length - 40} more`);
    if (differs.length) {
      console.log('\nWARNING: these files differ between the website wallet and the project (the desktop app serves the project’s):');
      for (const rel of differs) console.log(`  ${rel}`);
      process.exitCode = 2;
    }
  }
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(`Stopped, nothing was changed: ${error.message}`);
  process.exit(1);
}
