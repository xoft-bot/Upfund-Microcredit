#!/usr/bin/env bash
# Usage: [UPFUND_SOURCE=/path/to/original] ./run.sh     (start the sign-in emulator first; see workspace/README.md)
# UPFUND_SOURCE is only needed when this project is not inside the original checkout.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
[ -n "${UPFUND_SOURCE:-}" ] || { [ -f "$here/../../../cloudflare/worker.ts" ] && UPFUND_SOURCE="$(cd "$here/../../.." && pwd)"; } || { echo "Set UPFUND_SOURCE to your checkout of the original repository." >&2; exit 1; }
export UPFUND_SOURCE UPFUND_EMBEDDED_IMAGE="${UPFUND_EMBEDDED_IMAGE:-$here/empty.tar}" FIREBASE_AUTH_EMULATOR_HOST="${FIREBASE_AUTH_EMULATOR_HOST:-127.0.0.1:9099}"
[ -f "$UPFUND_EMBEDDED_IMAGE" ] || env -u UPFUND_EMBEDDED_IMAGE node "$here/image.mjs" "$UPFUND_EMBEDDED_IMAGE"
exec node --import "$UPFUND_SOURCE/node_modules/tsx/dist/loader.mjs" --import "$here/register.mjs" "$here/serve.mjs"
