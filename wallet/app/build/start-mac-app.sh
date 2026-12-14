#!/bin/sh
# Starts the Nostra wallet from "Nostra Wallet.app". The app carries its own Node.js (Contents/Resources/runtime),
# so nothing has to be installed. A download made without it falls back to a Node.js 22+ already on this Mac.
BASE="$(cd "$(dirname "$0")/../Resources" && pwd)"
# Ask the Mac's chip itself. Opened from Finder, a script can run in Intel mode on an Apple-chip Mac, and then
# "uname -m" says x86_64 there too (Info.plist asks for native mode first; this covers the case where that is not followed).
if [ "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then NODE="$BASE/runtime/node-arm64"; else NODE="$BASE/runtime/node-x64"; fi
if [ ! -x "$NODE" ]; then
  # Apps opened from Finder don't see the terminal's PATH, so the usual places for Node are added here.
  PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin"
  for d in "$HOME"/.nvm/versions/node/*/bin; do [ -x "$d/node" ] && PATH="$PATH:$d"; done
  NODE="$(command -v node 2>/dev/null)"
  if [ -z "$NODE" ] || [ "$("$NODE" -p 'Number(process.versions.node.split(".")[0]) >= 22' 2>/dev/null)" != true ]; then
    osascript -e 'display dialog "This copy of the Nostra wallet needs Node.js 22 or newer. It is free from nodejs.org." buttons {"Cancel", "Get Node.js"} default button 2 with title "Nostra wallet"' \
      -e 'if button returned of result is "Get Node.js" then open location "https://nodejs.org"' >/dev/null 2>&1
    exit 1
  fi
fi
cd "$BASE/wallet" && exec "$NODE" wallet/app/start.mjs --app "$@"
