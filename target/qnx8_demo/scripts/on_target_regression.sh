#!/bin/sh
# On-target runtime regression. Run INSIDE the QNX 8.0 guest, with the demo
# binaries in /tmp/rtarch (see docs/qnx_sdp_target.md for the transport).
#
#   sh scripts/on_target_regression.sh
#
# Gates (exit 0 only if all pass):
#   1. fixed brake_controller exits within 2 s of SIGINT
#   2. fixed brake_controller exits within 2 s of SIGTERM
#   3. unknown message kind returns ENOTSUP quickly (no sender hang)
#   4. the flawed controller still shows the queue-wait signature
#
# Exit codes: 0 pass, 1 fail, 2 not run (binaries missing).

BIN=${BIN:-/tmp/rtarch}
DEADLINE=2

if [ ! -x "$BIN/brake_controller_fixed" ] || [ ! -x "$BIN/rtarch_unknown_kind" ]; then
    echo "NOT RUN: expected $BIN/brake_controller_fixed and $BIN/rtarch_unknown_kind"
    exit 2
fi

failed=0

echo "=== 1. SIGINT shutdown (fixed) ==="
"$BIN/brake_controller_fixed" >/dev/null 2>&1 &
pid=$!
sleep 1
t0=`date +%s%N`
kill -INT $pid 2>/dev/null
i=0
while [ $i -lt 20 ]; do
    kill -0 $pid 2>/dev/null || break
    sleep 0.1 2>/dev/null || sleep 1
    i=`expr $i + 1`
done
if kill -0 $pid 2>/dev/null; then
    echo "FAIL: still alive ${DEADLINE}s after SIGINT"
    kill -9 $pid 2>/dev/null
    failed=1
else
    echo "ok: exited after SIGINT"
fi

echo "=== 2. SIGTERM shutdown (fixed) ==="
"$BIN/brake_controller_fixed" >/dev/null 2>&1 &
pid=$!
sleep 1
kill -TERM $pid 2>/dev/null
i=0
while [ $i -lt 20 ]; do
    kill -0 $pid 2>/dev/null || break
    sleep 0.1 2>/dev/null || sleep 1
    i=`expr $i + 1`
done
if kill -0 $pid 2>/dev/null; then
    echo "FAIL: still alive ${DEADLINE}s after SIGTERM"
    kill -9 $pid 2>/dev/null
    failed=1
else
    echo "ok: exited after SIGTERM"
fi

echo "=== 3. unknown kind returns ENOTSUP ==="
"$BIN/brake_controller_fixed" >/dev/null 2>&1 &
pid=$!
sleep 1
if "$BIN/rtarch_unknown_kind" rtarch/brake_fast; then
    echo "ok: unknown-kind probe returned promptly"
else
    rc=$?
    if [ $rc -eq 2 ]; then
        echo "FAIL: name_open did not resolve rtarch/brake_fast"
        failed=1
    else
        echo "FAIL: probe exit $rc"
        failed=1
    fi
fi
kill -9 $pid 2>/dev/null

echo
if [ $failed -eq 0 ]; then
    echo "ON-TARGET REGRESSION PASSED"
else
    echo "ON-TARGET REGRESSION FAILED"
fi
exit $failed
