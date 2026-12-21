# Security

The wallet opens on the mainnet, where coins are real. The code has had no outside review yet. Coins on the testnet are
worth nothing.

## Reporting a problem

If you find a way to read a key, a password or the 24 words, to make the wallet sign something its owner didn't
ask for, to make it show a payment that isn't real, or to reach the desktop app from another program or website,
please tell us privately first with GitHub's "Report a vulnerability" button (the Security tab of this
repository), rather than in a public issue.
Say what you found and, if you can, how to reproduce it. We will reply, fix it, and credit you if you wish.

Bugs that don't put anyone's keys or coins at risk can go in a normal issue.

## What is protected, and what isn't yet

Protected today:

- The wallet file is locked with the password: scrypt (N=2^17, r=8, p=1), then AES-256-GCM. Every 24-word wallet file
  our versions have made uses these settings. A file made elsewhere with lighter settings still opens, and an ordinary
  unlock doesn't change its settings in any of the three wallets (web, desktop, terminal). The web and desktop wallets
  lock it again with the current settings when you bring it in with "Open a wallet file", if its password meets today's
  rule, and when you change its password. The terminal wallet can't change a password: restore the 24 words there, and
  the new file has the current settings.
- While the wallet is unlocked, the keys live in a separate worker, away from the page. Locking ends the worker.
  Copies of secrets are wiped after use where JavaScript allows it.
- Every payment is signed with ML-DSA-65 and SLH-DSA-SHA2-128s. The wallet checks both signatures on your device for the
  payments in History and on each payment's own page. It says so when they don't check out, and when the sender's keys
  can't be tied to the sender's address. Overview shows the node's list without this check. The signatures cover the
  network name and its genesis id.
- The website's page loads its scripts with integrity values, so the browser refuses a changed one. The key worker, which
  holds the keys while the wallet is open, loads its own files, and those values don't cover them. The signed list in
  `releases/` covers every file. The site sets a strict content security policy whose only inline script is the import
  map, allowed by its hash, and never sends the wallet file, the password or the 24 words anywhere.
- The desktop app answers only on `127.0.0.1`, only to its own names, and its local routes need a token. A
  window gets it once, with a one-time code; the page itself carries no secret. Replacing a locked wallet file needs a
  proof signed with that wallet's own keys, and the old file is kept. Removing a wallet moves its file aside instead of deleting it.

Not protected yet:

- **Never use a wallet file someone else gives you**, even if you have its password. Whoever made it can hold its keys
  and take any coins you receive on it. No check in a wallet can prevent that.
- **No outside review.**
- **JavaScript can't promise that a secret is gone from memory.** The wallet wipes what it can and keeps keys in a
  worker, but a computer that is already taken over can read them.
- **The website wallet trusts the server that serves it.** Integrity values stop a changed page script from loading, but
  the page that carries those values comes from the same server. The desktop app doesn't have this limit: its files
  are on your computer.
- **Desktop version 1.0.0 (14 December 2026) is out of date.** It doesn't have the checks the website wallet has today, and
  its download is paused. Open the same wallet at wallet.nostra.sh or with the terminal wallet.
- **The desktop downloads are not signed** with a developer certificate yet. Check them against `SHA256SUMS.txt`.
- The wallet believes the node it is connected to about balances and history. It checks the signatures itself, but
  not the proof of work.
