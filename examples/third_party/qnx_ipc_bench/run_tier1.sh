#!/bin/sh
# Tier-1 external validity: build + run the THIRD-PARTY QNX example and feed
# its trace to RTArchitect.  See ATTRIBUTION.md for provenance and line counts.
set -e

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
PY="$ROOT/.venv/bin/python"
RTARCH="$ROOT/.venv/bin/rtarch"

cd "$HERE"
make clean >/dev/null 2>&1 || true
make

echo "=== 1. healthy load (8 requests) -> expect 0 findings ==="
./tier1_ipc 8 > /tmp/tier1_healthy.log 2>&1
"$RTARCH" analyze /tmp/tier1_healthy.log \
    --scenario "$ROOT/scenarios/brake_demo.json" \
    --output /tmp/tier1_healthy.html --json /tmp/tier1_healthy.json \
    --fail-on never

echo ""
echo "=== 2. heavy load (200 requests) -> expect QUEUE-WAIT-001 ==="
./tier1_ipc 200 > /tmp/tier1_heavy.log 2>&1
"$RTARCH" analyze /tmp/tier1_heavy.log \
    --scenario "$ROOT/scenarios/brake_demo.json" \
    --output /tmp/tier1_heavy.html --json /tmp/tier1_heavy.json \
    --fail-on never

echo ""
echo "Reports: /tmp/tier1_healthy.html /tmp/tier1_heavy.html"
echo "Instrumentation diff:  diff -u original/msg_server.c msg_server.c"
