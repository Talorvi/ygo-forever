#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -x ./node ]; then exec ./node desktop.js; fi
exec node desktop.js
