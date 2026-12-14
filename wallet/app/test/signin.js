// For the tests: signs in to a desktop app started with --data <data>, the way a second start of the app does. It reads
// the app's launch key file (this computer user's own), asks the app for a one-time code, and swaps it for the token.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

function launchFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.name === '.launch-key') out.push(p); else if (e.isDirectory()) launchFiles(p, out);
  }
  return out;
}
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function launchCode(base, data) {
  const newest = launchFiles(data).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  const key = readFileSync(newest, 'utf8').trim();
  return (await (await post(`${base}/local/launch`, { key })).json()).code;
}
export async function signIn(base, data) {
  const code = await launchCode(base, data);
  return (await (await post(`${base}/local/session`, { code })).json()).token;
}
