# Verify the Nostra wallet

The post-quantum wallet at wallet.nostra.sh runs in your browser. Your 24 words and keys never leave your device. But the
page itself comes from our server, so it matters that the page is exactly the one we released.

## What we do
- Every version of the wallet has a **release manifest**: a list of every file with its SHA-256 fingerprint. It is signed
  with our release key, which is kept offline and never on a server.
- The manifests are public, in `releases/` of this repository: https://github.com/NostraPQ/nostra-wallet/tree/main/releases
- A second watcher of ours, running on GitHub and not on our wallet server, compares wallet.nostra.sh with the newest signed
  manifest about once an hour and alerts the team on any difference: https://github.com/NostraPQ/wallet-watch
- The source of the newest release is in `web/` of this repository, the same bytes: `node compare.mjs` checks that.

The release key, since 19 Dec 2026 (it signs 19b and every release after it):

    ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAICYywIBcaTlz8xgkQLh7YPA0W45/y0uxY97+tvgKdjqn nostra-release-2026-12-19

Fingerprint: `SHA256:7tW0y2Qe8t+Oz/LzKRHGU/MNwFOZz1xHyi/wKHz81Wk`

**Release key rotated on 19 Dec 2026.** The first key (`SHA256:6A4dlPKdqmh1Tqs47yC4I50Ixh0QFLd0h8b3umPZorY`) can no
longer be used, so it was retired. It still counts for the four releases it signed (15b, 15c, 16a, 17a) and for nothing
else: `allowed_signers` marks it valid only before 19 Dec 2026 and names those four manifests by their SHA-256, and the
checker takes the old key for exactly those.

## Check it yourself

**Quick: the page.** The page lists the fingerprints of the scripts it loads, and your browser refuses those that don't
match. Not every file is covered that way (the background parts that hold your keys load their own code), so this checks
the page only: the full check below covers every file.

    curl -s https://wallet.nostra.sh/ | shasum -a 256

The answer must be the `sha256` of `"/"` in the newest `releases/wallet-<version>.json`.

**Full: every file, signature included.** You need Node.js 18 or newer and OpenSSH (already on macOS and Linux).
Take `check.mjs` and `allowed_signers` from https://github.com/NostraPQ/wallet-watch, then:

    node check.mjs --manifests https://raw.githubusercontent.com/NostraPQ/nostra-wallet/main/releases --signers allowed_signers

`same 19g` (or the newest version) means every file you were served is the signed release. Anything else: don't type
your words, and tell us.

**Just the signature of a manifest:**

    ssh-keygen -Y verify -f allowed_signers -I nostra-release -n nostra-wallet-release -s wallet-19g.json.sig < wallet-19g.json

It must say `Good "nostra-wallet-release" signature for nostra-release with ED25519 key SHA256:7tW0y2Qe8t+Oz/LzKRHGU/MNwFOZz1xHyi/wKHz81Wk`.

A release from before the rotation (15b to 17a) is checked at the time it was made, because the first key is retired:
add `-O verify-time=20261218` to the command. It must then name the first key, `SHA256:6A4dlPKdqmh1Tqs47yC4I50Ixh0QFLd0h8b3umPZorY`.

## Good habits
- Open the wallet by typing wallet.nostra.sh yourself. Nostra never asks for your 24 words: not by mail, Telegram or X.
- For larger amounts, use the terminal wallet with your own node ([nostra-chain](https://github.com/NostraPQ/nostra-chain)):
  its code comes from a download you can check once, not from our server on every visit.
- Something looks different, or the site asks for your words out of the blue? Stop, and tell us.
