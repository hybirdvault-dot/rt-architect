#!/usr/bin/env bash
#
# End-to-end smoke test for RTArchitect.
#
#   scripts/smoke_test_qnx.sh [sim|qnx]     (default: sim)
#
# sim : runs the host-side simulation of the real C sources. Works today,
#       needs no QNX license, and exercises the whole pipeline end to end.
# qnx : boots the real QEMU guest, runs the demos inside it, extracts slog2info
#       and analyses the genuine QNX log. Requires the SDP + image.
#
# Assertions
#   flawed : at least one critical finding
#   fixed  : fewer critical findings than flawed.
#            On real QNX the expectation is zero critical findings. The host
#            simulation cannot promise that: the fixed controller logs both
#            channels under one service name, so the graph sees a single
#            brake_controller node whose p95 processing includes the
#            intentionally-slow channel. BOTTLENECK-001 therefore fires whenever
#            that slow path exceeds 50% of the deadline, which Linux scheduling
#            noise makes routine. It is a property of the merged node, not of
#            the architecture; see docs/rules.md. Do not "fix" this by renaming
#            channels without re-capturing the QNX evidence.
#
# Exit code 0 = pass, 1 = fail, 2 = not run (environment not configured).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BACKEND="${1:-sim}"
FLAWED_LOG="examples/logs/smoke_flawed.log"
FIXED_LOG="examples/logs/smoke_fixed.log"

# Resolve a Python interpreter: honour $PYTHON, then the repo venv, then the
# system interpreter.  The CI runner has no .venv, so the fallback matters.
PYTHON_BIN="${PYTHON:-}"
if [ -z "$PYTHON_BIN" ]; then
    if [ -x "$ROOT/.venv/bin/python" ]; then
        PYTHON_BIN="$ROOT/.venv/bin/python"
    elif command -v python3 >/dev/null 2>&1; then
        PYTHON_BIN="$(command -v python3)"
    elif command -v python >/dev/null 2>&1; then
        PYTHON_BIN="$(command -v python)"
    else
        echo "ERROR: no Python interpreter found (set \$PYTHON)" >&2
        exit 1
    fi
fi

analyze() {
    "$PYTHON_BIN" - "$1" "$2" <<'PY'
import sys
from rtarch.parser import parse_log
from rtarch.graph import build_graph
from rtarch.metrics import compute_edge_metrics, compute_node_metrics
from rtarch.rules import run_rules
from rtarch.scenario import load_scenario

log_path, scenario_path = sys.argv[1], sys.argv[2]
events = parse_log(log_path)
scenario = load_scenario(scenario_path)
graph = build_graph(events)
edges = compute_edge_metrics(events)
nodes = compute_node_metrics(graph, edges, events, scenario)
findings = run_rules(nodes, edges, scenario)

critical = sum(1 for f in findings if f.severity == "critical")
warning = sum(1 for f in findings if f.severity == "warning")
rules = ",".join(sorted({f.rule_id for f in findings}))
print(f"events={len(events)}")
print(f"nodes={graph.number_of_nodes()}")
print(f"edges={graph.number_of_edges()}")
print(f"critical={critical}")
print(f"warning={warning}")
print(f"rules={rules}")
PY
}

field() {  # field <name> <summary>
    printf '%s\n' "$2" | sed -n "s/^$1=//p" | head -1
}

run_sim_backend() {
    echo "=== host simulation backend ==="
    (cd target/linux_sim && make >/dev/null 2>&1)
    # Bound each run: on a loaded runner a client thread can block in MsgSend,
    # and an unbounded join would hang CI.
    timeout 120 target/linux_sim/rtarch_sim flawed > "$ROOT/$FLAWED_LOG" 2>&1
    timeout 120 target/linux_sim/rtarch_sim fixed  > "$ROOT/$FIXED_LOG" 2>&1
}

run_qnx_backend() {
    echo "=== real QNX backend ==="
    echo "NOT RUN: the guest transport is image-specific."
    echo "  1. boot the image:  bash scripts/boot_qnx_qemu.sh <image>"
    echo "  2. copy target/qnx8_demo/bin/* into the guest (/tmp)"
    echo "  3. run sh scripts/run_flawed_demo.sh and sh scripts/run_fixed_demo.sh"
    echo "  4. extract slog2info to examples/logs/real_qnx_{flawed,fixed}_slog2.txt"
    echo "  See docs/qnx_sdp_target.md for the supported procedure."
    echo "  (Deliberately not reported as PASS: no guest was driven here.)"
    exit 2
}

run_backend() {
    if [ "$BACKEND" = "qnx" ]; then
        run_qnx_backend
    else
        run_sim_backend
    fi
}

main() {
    run_backend

    echo
    echo "=== flawed log ==="
    flawed_summary="$(analyze "$FLAWED_LOG" scenarios/brake_demo.json)"
    echo "$flawed_summary"
    flawed_critical="$(field critical "$flawed_summary")"
    flawed_rules="$(field rules "$flawed_summary")"

    echo
    echo "=== fixed log ==="
    fixed_summary="$(analyze "$FIXED_LOG" scenarios/brake_demo.json)"
    echo "$fixed_summary"
    fixed_critical="$(field critical "$fixed_summary")"
    fixed_rules="$(field rules "$fixed_summary")"

    echo
    echo "=== assertions ==="
    failed=0

    if [ "$flawed_critical" -lt 1 ]; then
        echo "FAIL: flawed log produced $flawed_critical critical findings (expected >= 1)"
        failed=1
    else
        echo "ok: flawed log has $flawed_critical critical finding(s)"
    fi

    if [ "$BACKEND" = "qnx" ]; then
        if [ "$fixed_critical" -ne 0 ]; then
            echo "FAIL: fixed log produced $fixed_critical critical findings (expected 0)"
            failed=1
        else
            echo "ok: fixed log has 0 critical findings"
        fi
    else
        # The sim cannot resolve the fast/slow channel split (one service name),
        # so BOTTLENECK-001 legitimately persists there; the discriminative
        # signal is that critical findings still drop.
        if [ "$fixed_critical" -ge "$flawed_critical" ]; then
            echo "FAIL: fixed log has $fixed_critical critical findings, flawed had $flawed_critical"
            failed=1
        else
            echo "ok: critical findings dropped $flawed_critical -> $fixed_critical"
            echo "note: BOTTLENECK-001 may persist on the merged sim node (see header)"
        fi
    fi

    echo
    if [ "$failed" -eq 0 ]; then
        echo "SMOKE TEST PASSED ($BACKEND backend)"
    else
        echo "SMOKE TEST FAILED ($BACKEND backend)"
    fi
    return "$failed"
}

main
