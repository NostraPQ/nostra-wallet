#!/bin/sh
# Makes the desktop wallet downloads in wallet/app/dist/, one for each kind of computer. Run it on a Mac after any change:
#   sh wallet/app/pack.sh
# Nothing is downloaded or uploaded here, and nothing is signed with a developer certificate (fine for the testnet).
# The Mac and Windows downloads carry their own Node.js, so they open with a double-click and nothing has to be
# installed. That runtime is fetched once, pinned and checked, by: node wallet/app/build/get-runtime.mjs
# Without it the downloads are still made, but then they need Node.js 22 or newer on the computer that runs them.
# The Linux download always uses the computer's own Node.js.
set -eu
cd "$(dirname "$0")"
# The screens are the website wallet's: copy them in first, so every download carries the wallet as it is now.
node make-desktop.mjs >/dev/null && node make-desktop.mjs --check
VERSION=$(node -p "require('./package.json').version")
# The mainnet release's folder, as start.mjs names it (one line there)
MAIN_CHAIN=$(sed -n "s/^const MAINNET_CHAIN = '\([^']*\)';.*/\1/p" start.mjs)
[ -n "$MAIN_CHAIN" ] && [ -d "../../$MAIN_CHAIN" ] || { echo "start.mjs names no mainnet chain folder that exists ($MAIN_CHAIN)"; exit 1; }
OUT="dist"; rm -rf "$OUT"; mkdir -p "$OUT"
RT=".runtime/v$(node -p "require('./build/runtime.json').version")"
if node build/get-runtime.mjs --check >/dev/null 2>&1; then echo "Carrying its own Node.js: yes ($RT)"; else RT=""; echo "Carrying its own Node.js: NO (run build/get-runtime.mjs first). These downloads need Node.js 22+ installed."; fi
box="$PWD/.pack-box"; rm -rf "$box"; mkdir -p "$box"; trap 'rm -rf "$box"' EXIT # inside the project, removed at the end
# The app itself, without its tests, drawing tools and trial pages
add_app() {
  # The files keep the places they have in the project (wallet/app, chain, clavis), because they find each other by them
  a="$1/wallet/app"; mkdir -p "$a"
  cp -R start.mjs package.json core miner vendor ui "$a/"; cp "Read me first.txt" "$1/"
  rm -rf "$a/ui/lab"; find "$a" -name ".*" -type f -delete # no trial pages, no build notes
  # The wallet runs its own node, so each download carries the node's code (chain/), without its tests and saved
  # blocks, and the signature code (clavis/vendor/, with its licence notes)
  mkdir -p "$1/chain" "$1/clavis"
  for f in ../../chain/*.js ../../chain/package.json; do cp "$f" "$1/chain/"; done
  # The mainnet's and the rehearsal's node: the folder start.mjs names (MAINNET_CHAIN), with its own vendor/ (ml-kem
  # and its licence), without its tests and saved blocks
  mkdir -p "$1/$MAIN_CHAIN"
  for f in "../../$MAIN_CHAIN"/*.js "../../$MAIN_CHAIN/package.json"; do cp "$f" "$1/$MAIN_CHAIN/"; done
  cp -R "../../$MAIN_CHAIN/vendor" "$1/$MAIN_CHAIN/"
  cp -R ../../clavis/vendor "$1/clavis/"; cp ../../clavis/LICENSE ../../clavis/THIRD-PARTY.md "$1/clavis/"
  find "$1" -name .DS_Store -delete
}
same_time() { find "$1" -exec touch -t 202612060000 {} +; } # the same zip from the same files

# Windows and Linux: a folder with the wallet and a start file
for os in windows linux; do
  dir="$box/$os/nostra-wallet"; add_app "$dir"
  if [ "$os" = windows ]; then
    tr -d '\r' < build/start-windows.bat | awk '{ printf "%s\r\n", $0 }' > "$dir/Nostra Wallet.bat" # Windows line ends
    if [ -n "$RT" ]; then mkdir -p "$dir/runtime"; cp "$RT/windows/node.exe" "$RT/LICENSE-nodejs.txt" "$dir/runtime/"; fi
    # The wallet's icon for Windows (the 256-pixel picture inside an .ico), and a file that puts a shortcut with
    # that icon on the desktop.
    sips -z 256 256 ui/icon-512.png --out "$box/icon-256.png" >/dev/null
    node -e "const fs=require('fs'),p=fs.readFileSync(process.argv[1]),h=Buffer.alloc(22);h.writeUInt16LE(1,2);h.writeUInt16LE(1,4);h.writeUInt16LE(1,10);h.writeUInt16LE(32,12);h.writeUInt32LE(p.length,14);h.writeUInt32LE(22,18);fs.writeFileSync(process.argv[2],Buffer.concat([h,p]))" "$box/icon-256.png" "$dir/Nostra Wallet.ico"
    cp build/add-desktop-shortcut.bat "$dir/Add a desktop shortcut.bat"
  else sed 's/node start.mjs/node wallet\/app\/start.mjs/' start-on-linux.sh > "$dir/start-on-linux.sh"; chmod +x "$dir/start-on-linux.sh"; fi
  same_time "$box/$os"
done
(cd "$box/windows" && zip -qrX - nostra-wallet) > "$OUT/nostra-wallet-$VERSION-windows.zip"
# Owner and group are written as 0, so the archive doesn't carry the name of the computer's user who made it.
(cd "$box/linux" && COPYFILE_DISABLE=1 tar --uid 0 --gid 0 --uname '' --gname '' -cf - nostra-wallet | gzip -n) > "$OUT/nostra-wallet-$VERSION-linux.tar.gz" # -n: no time in the file, so the same files give the same download
[ -z "$(tar -tvzf "$OUT/nostra-wallet-$VERSION-linux.tar.gz" | awk '$3 != "0" || $4 != "0"')" ] || { echo "The Linux archive names an owner. Not made."; rm -f "$OUT/nostra-wallet-$VERSION-linux.tar.gz"; exit 1; }

# Mac: an app. Double-click it and the wallet opens in its own window.
app="$box/mac/Nostra Wallet/Nostra Wallet.app"; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
add_app "$app/Contents/Resources/wallet"
cp build/start-mac-app.sh "$app/Contents/MacOS/nostra-wallet"; chmod +x "$app/Contents/MacOS/nostra-wallet"
if [ -n "$RT" ]; then mkdir -p "$app/Contents/Resources/runtime"; cp "$RT/mac/node-arm64" "$RT/mac/node-x64" "$RT/LICENSE-nodejs.txt" "$app/Contents/Resources/runtime/"; fi
sed "s/@VERSION@/$VERSION/g" build/Info.plist > "$app/Contents/Info.plist"
set="$box/icon.iconset"; mkdir -p "$set" # the icon, from the wallet's own picture
for size in 16 32 128 256 512; do
  sips -z $size $size ui/icon.png --out "$set/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) ui/icon.png --out "$set/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$set" -o "$app/Contents/Resources/icon.icns" 2>/dev/null || true
cp "Read me first.txt" "$box/mac/Nostra Wallet/"
xattr -cr "$box/mac" 2>/dev/null || true; same_time "$box/mac"
ditto -c -k --norsrc --keepParent "$box/mac/Nostra Wallet" "$OUT/nostra-wallet-$VERSION-mac.zip"

# What this build is, for the website's wallet page: it offers the downloads only when they
# carry their own Node.js.
node -e "require('fs').writeFileSync('$OUT/build.json', JSON.stringify({ version: '$VERSION', node: '$RT' ? require('./build/runtime.json').version : null }) + '\n')"
# Anyone can check a download against these
(cd "$OUT" && shasum -a 256 nostra-wallet-* > SHA256SUMS.txt)
ls -l "$OUT"
