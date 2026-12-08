#!/bin/sh
# Opens the Nostra wallet. Needs Node.js 22 or newer (nodejs.org).
cd "$(dirname "$0")" && node start.mjs "$@"
