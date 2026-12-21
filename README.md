<p align="center"><img src="banner.png" alt="nostra-wallet: the post-quantum wallet, for the web and the desktop" width="100%"></p>

# nostra-wallet

The wallet for Nostra, a proof-of-work layer 1 where every payment needs two post-quantum signatures. This is the
website wallet at [wallet.nostra.sh](https://wallet.nostra.sh) and the desktop app for Mac, Windows and Linux. Both
come from the same screens and the same code.

**It opens on the mainnet, where coins are real.** The testnet, whose coins are worth nothing, is one press away. The
code has had no outside review yet. See [SECURITY.md](SECURITY.md).

The website wallet here is release **19g** (21 December 2026), the one in `releases/wallet-19g.json`. What changed: [CHANGELOG.md](CHANGELOG.md).

**The desktop download is paused.** Version 1.0.0 (14 December 2026) doesn't have the checks the website wallet has today,
and the next version isn't out yet. A wallet made with it opens at [wallet.nostra.sh](https://wallet.nostra.sh): use
"Save a copy" in the app, then "Open it here" on the website, or type your 24 words. The desktop source here already uses
the 19g screens.

Node.js 22 or later, nothing else. No packages are installed: the few libraries it uses are copied in
and listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The terminal wallet (`nostra wallet …`) lives with the node in
[nostra-chain](https://github.com/NostraPQ/nostra-chain). It opens the same wallet file.

## What it does

- **24 words** make both of an account's keys, with hashing only. The words work for Nostra and nothing else.
- **Two signatures on every payment:** ML-DSA-65 (FIPS 204) and SLH-DSA-SHA2-128s (FIPS 205). The wallet signs with
  both, and checks both for the payments in History and on each payment's own page.
- **A locked wallet file:** scrypt and AES-256-GCM. On the website it is kept in the browser, in the desktop app as
  a file on disk. Nothing with a key in it is ever sent anywhere.
- **Send, receive, history,** one page per payment with its confirmations (100 are final on the mainnet, seven on
  the testnet), several wallets and several accounts in each, an address book, watch-only wallets, private notes.
- **A failed request never leaves a dead end:** every screen says what went wrong in plain words and has a
  "Try again" button that really asks again.
- **Key change:** an account can change both keys and keep its address. This wallet can prepare and check the
  signed request. Sending it from here comes later; the terminal wallet can send one today.

## What is in this folder

| Folder | What it is |
|---|---|
| `web/` | The website wallet, release 19g: plain files, no build step. The same files wallet.nostra.sh serves, and `compare.mjs` checks that |
| `releases/` | The signed list of every file, with its SHA-256, for each website release. How to check one: [VERIFY.md](VERIFY.md) |
| `wallet/app/` | The desktop app: a small local server (`start.mjs`), a miner engine (`miner/`, not shown in the screens of this version), the files that pack the downloads, and the tests |
| `chain-1.0.0/` | Node 1.0.0, with only the paths to the signature code changed. The desktop wallet uses it to sign and check on the mainnet, with the same payment code as the website. As a node it is too old to follow the mainnet: use [nostra-chain](https://github.com/NostraPQ/nostra-chain) |
| `chain/` | An old testnet node (0.3.4). The desktop wallet uses it to sign and check on the testnet, and its tests start a local node with it. It can't follow the testnet past block 16,099. Its `rules.js` still holds an early mainnet plan with a tail, which nothing uses |
| `clavis/vendor/` | The signature and hash code both wallets load |

The desktop app's screens are not stored twice. `make-desktop.mjs` copies them from `web/` into `wallet/app/` and
changes only where the wallet file is kept.

## Run the desktop wallet from this folder

```sh
node wallet/app/make-desktop.mjs     # once, and again after any change in web/
node wallet/app/start.mjs            # opens the wallet in its own window
```

It answers only on this computer (`127.0.0.1`). It opens on the mainnet through `https://explorer.nostra.sh`, or on the
testnet with `--network testnet`, unless you choose another node in Settings or with `--node http://127.0.0.1:4210`.

Other options: `--port 4198`, `--data <folder>` (where the wallet files are kept), `--no-open`.

## Tests

```sh
node wallet/app/make-desktop.mjs
cd wallet/app && npm test
```

59 tests. They start a local node and the app, make wallets, send payments and check both signatures.

## The website wallet

`web/` is static: any web server can serve it. It asks the public nodes at `https://explorer.nostra.sh/api` (mainnet) and
`https://testnet.nostra.sh/api` (testnet), named in `web/core/networks.js`. The page loads its scripts through an import map
with integrity values, so the browser refuses a changed one. The key worker loads its own files, which those values don't
cover: the signed list in `releases/` covers every file.

## Compare this folder with the wallet online

```sh
node compare.mjs
```

It downloads every file in `web/` from `https://wallet.nostra.sh` and compares the bytes. It also checks that every
script the online page names is in this folder. If something differs, it lists the file with both SHA-256 values.

To check one file by hand, for example the one that holds the keys and signs:

```sh
curl -s https://wallet.nostra.sh/ui/js/keys-worker.js | shasum -a 256
shasum -a 256 web/ui/js/keys-worker.js
```

The two lines must start with the same 64 characters. When the online wallet is updated, this folder is updated
with it. In the minutes between the two, the tool shows which files are new.

## Make the downloads

```sh
node wallet/app/build/get-runtime.mjs    # once: fetches Node.js from nodejs.org, pinned by version and SHA-256
sh wallet/app/pack.sh                    # on a Mac: makes the Mac, Windows and Linux downloads in wallet/app/dist/
```

The Mac and Windows downloads carry their own Node.js, so they open with a double-click. They are not signed with
a developer certificate yet: `wallet/app/Read me first.txt` says what the computer asks the first time.

## Licence

MIT. See [LICENSE](LICENSE).
