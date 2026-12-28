#!/usr/bin/env bash
# Every check of the Upfund workspace, on this machine only, with invented people and money. Nothing here can reach a live service.
#   integration/check.sh [folder for logs and pictures]        ONLY="rules build backend" integration/check.sh   (some of them)
# Needs: Node 22+, bun, Python 3 with Playwright and Chromium, and both sets of packages installed (see README.md). Free ports: 3100, 8080, 9099.
set -u
here="$(cd "$(dirname "$0")" && pwd)"; project="$(dirname "$here")"; out="${1:-/tmp/upfund-check}"; mkdir -p "$out"; out="$(cd "$out" && pwd)"
if [ -z "${UPFUND_SOURCE:-}" ] && [ -f "$project/../cloudflare/worker.ts" ]; then UPFUND_SOURCE="$(cd "$project/.." && pwd)"; fi
: "${UPFUND_SOURCE:?Set UPFUND_SOURCE to your checkout of the original repository.}"; export UPFUND_SOURCE
export UPFUND_EMBEDDED_IMAGE="$out/empty.tar"
all="rules types launch build demo checklist safety original backend identity"; only=" ${ONLY:-$all} "; failed=0; summary="$out/summary.txt"; : > "$summary"
background=(); stop() { for p in "${background[@]:-}"; do [ -n "$p" ] && kill -- "-$p" 2>/dev/null; done; background=(); }
trap stop EXIT
note() { echo "$1" | tee -a "$summary"; }
wanted() { [[ "$only" == *" $1 "* ]]; }
check() { local name="$1"; shift; wanted "$name" || { note "NOT RUN  $name"; return; }; if "$@" > "$out/$name.log" 2>&1; then note "PASS     $name"; else note "FAIL     $name (see $out/$name.log)"; failed=1; fi; }
up() { local name="$1" url="$2"; shift 2; curl -s -o /dev/null "$url" && { echo "$url is already in use; stop it first." >&2; exit 2; }
  setsid "$@" > "$out/$name.log" 2>&1 & background+=($!); for _ in $(seq 1 120); do curl -s -o /dev/null "$url" && return; sleep 1; done; echo "$name did not start; see $out/$name.log" >&2; exit 2; }
cd "$project"

check rules bunx vitest run --maxWorkers=2
check types bunx tsc --noEmit
# The real release, opened at Upfund's address with invented replies. Before "build": both write to client/dist.
launch() { (cd "$UPFUND_SOURCE" && npm run build:cloudflare:production) && python3 -u src/test/e2e/launch.py "$UPFUND_SOURCE/client/dist" "$out/launch"; }
if [ -f "$UPFUND_SOURCE/scripts/release-env.mjs" ]; then check launch launch; else note "NOT RUN  launch (this original has no release settings yet)"; fi
builds() (
  (cd "$UPFUND_SOURCE" && VITE_FIREBASE_MODE=mock node node_modules/vite/bin/vite.js build --config client/vite.config.ts) &&
  bunx vite build --config integration/original-host/vite.config.ts --mode local-check
)
check build builds

if wanted demo || wanted checklist || wanted safety; then
  # The sign-in form's replies are invented by the checks; this address answers nothing.
  up demo-server http://localhost:8080/trial env VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=local-check-only bun run dev
fi
check demo python3 -u src/test/e2e/trial_journey.py "$out/demo"
check checklist python3 -u src/test/e2e/checklist.py
check safety python3 -u src/test/e2e/upfund_safety.py "$out/safety"
stop

if wanted original || wanted backend || wanted identity; then env -u UPFUND_EMBEDDED_IMAGE node integration/local-original/image.mjs "$UPFUND_EMBEDDED_IMAGE" | tee -a "$summary"; fi
# On a machine set to UTC one of these fails: days overdue in collector-reporting.integration.test.ts (see workspace/README.md).
original_tests() (cd "$UPFUND_SOURCE" && node node_modules/vitest/vitest.mjs run --config "$here/local-original/vitest.original.config.mjs")
check original original_tests
emulator() { cd "$UPFUND_SOURCE" && exec node node_modules/firebase-tools/lib/bin/firebase.js emulators:start --config "$FIREBASE_CHECK_CONFIG" --only auth --project demo-upfund; }; export -f emulator; export FIREBASE_CHECK_CONFIG="$here/local-original/firebase.json"
for journey in backend identity; do
  wanted $journey || { note "NOT RUN  $journey"; continue; }
  # Each starts from an empty database.
  up "$journey-sign-in" http://127.0.0.1:9099/ bash -c emulator
  up "$journey-server" http://127.0.0.1:3100/health env ROTATE_ADDRESS=1 "CHECK_LOG=$out/$journey-addresses.txt" integration/local-original/run.sh
  check $journey python3 -u "src/test/e2e/original_$journey.py" "$out/$journey"; stop; while curl -s -o /dev/null http://127.0.0.1:3100/health; do sleep 1; done; while curl -s -o /dev/null http://127.0.0.1:9099/; do sleep 1; done
done
exit $failed
