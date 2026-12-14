// For the tests: loaded with --import, it stops the app from opening a browser window and prints what it would open.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
const real = cp.spawn;
cp.spawn = (cmd, args = [], opts) => {
  const url = args.find(a => /^--app=|^https?:/.test(a));
  if (url) { console.log(`WOULD OPEN ${url.replace(/^--app=/, '')}`); return { unref() {}, on() { return this; } }; }
  return real(cmd, args, opts);
};
syncBuiltinESMExports();
