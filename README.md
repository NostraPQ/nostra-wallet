# nostra-wallet

The wallet for Nostra, a proof-of-work layer 1 where every payment needs two post-quantum signatures. This is the
website wallet at [wallet.nostra.sh](https://wallet.nostra.sh) and the desktop app for Mac, Windows and Linux. Both
are the same screens and the same code.

**Testnet software.** Testnet N are worth nothing, and the code has had no outside review. See
[SECURITY.md](SECURITY.md).

Version 0.2.0. Node.js 22 or later, nothing else. No packages are installed: the few libraries it uses are copied in
and listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

The terminal wallet (`nostra wallet …`) lives with the node in
[nostra-chain](https://github.com/NostraPQ/nostra-chain). It opens the same wallet file.

## What it does

- **24 words** make both of an account's keys, with hashing only. The words work for Nostra and nothing else.
- **Two signatures on every payment:** ML-DSA-65 (FIPS 204) and SLH-DSA-SHA2-128s (FIPS 205). The wallet signs with
  both and checks both on every payment it shows.
- **A locked wallet file:** scrypt and AES-256-GCM. On the website it is kept in the browser, in the desktop app as
  a file on disk. Nothing with a key in it is ever sent anywhere.
- **Send, receive, history,** one page per payment with its confirmations (seven are final), several wallets and
  several accounts in each, an address book, watch-only wallets, private notes.
- **A failed request never leaves a dead end:** every screen says what went wrong in plain words and has a
  "Try again" button that really asks again.
- **Key change:** an account can change both keys and keep its address. This wallet can prepare and check the
  signed request. Sending it from here comes later; the terminal wallet can send one today.

## What is in this folder

| Folder | What it is |
|---|---|
| `web/` | The website wallet: plain files, no build step. The same files wallet.nostra.sh serves |
| `wallet/app/` | The desktop app: a small local server (`start.mjs`), a miner engine (`miner/`, not shown in the screens of this version), the files that pack the downloads, and the tests |
| `chain/` | The node's code. The desktop wallet uses it to sign and check, and its tests start a local node with it |
| `clavis/vendor/` | The signature and hash code both wallets load |

The desktop app's screens are not stored twice. `make-desktop.mjs` copies them from `web/` into `wallet/app/` and
changes only where the wallet file is kept.

## Run the desktop wallet from this folder

```sh
node wallet/app/make-desktop.mjs     # once, and again after any change in web/
node wallet/app/start.mjs            # opens the wallet in its own window
```

It answers only on this computer (`127.0.0.1`) and uses the public testnet through `https://nostra.sh` unless you
choose another node in Settings or with `--node http://127.0.0.1:4310`.

Other options: `--port 4198`, `--data <folder>` (where the wallet files are kept), `--no-open`.

## Tests

```sh
node wallet/app/make-desktop.mjs
cd wallet/app && npm test
```

30 tests. They start a local node and the app, make wallets, send payments and check both signatures.

## The website wallet

`web/` is static. Any web server can serve it, as long as it passes `/api/*` to a Nostra node's API. The page
loads its scripts through an import map with an integrity value for every file, so a changed file is refused by
the browser.

To compare this folder with the wallet that is online, take any file under `web/`, fetch the same path from
`https://wallet.nostra.sh/` and compare the two.

## Make the downloads

```sh
node wallet/app/build/get-runtime.mjs    # once: fetches Node.js from nodejs.org, pinned by version and SHA-256
sh wallet/app/pack.sh                    # on a Mac: makes the Mac, Windows and Linux downloads in wallet/app/dist/
```

The Mac and Windows downloads carry their own Node.js, so they open with a double-click. They are not signed with
a developer certificate yet: `wallet/app/Read me first.txt` says what the computer asks the first time.

## Licence

MIT. See [LICENSE](LICENSE).
