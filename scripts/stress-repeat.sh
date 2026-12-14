#!/usr/bin/env bash
# Runs a vitest selection repeatedly while the app unit suite loops in the background as load.
# Usage: scripts/stress-repeat.sh <count> <vitest args…>
#   scripts/stress-repeat.sh 10 tests/shared/parser-cost.test.ts --coverage
set -u

if [ "$#" -lt 2 ]; then
  echo "usage: $0 <count> <vitest args…>" >&2
  exit 2
fi

count="$1"
shift
cd "$(dirname "$0")/.."

load_pid=""
stop_load() {
  if [ -n "$load_pid" ]; then
    kill -- "-$load_pid" 2>/dev/null || kill "$load_pid" 2>/dev/null
    wait "$load_pid" 2>/dev/null
    load_pid=""
  fi
}
trap stop_load EXIT
trap 'exit 130' INT TERM

# Own process group, so the whole loop and its vitest children end together.
set -m
( while true; do npm run test:unit:app >/dev/null 2>&1; done ) &
load_pid=$!
set +m

echo "load: $(uptime)"
failures=0
for run in $(seq 1 "$count"); do
  if npx vitest run "$@"; then
    echo "stress run $run/$count: ok"
  else
    failures=$((failures + 1))
    echo "stress run $run/$count: FAILED"
  fi
done
echo "load after: $(uptime)"
echo "stress result: $count runs, $failures failed"
[ "$failures" -eq 0 ]
