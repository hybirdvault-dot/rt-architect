#!/usr/bin/env bash
#
# Observer-effect benchmark: what does the instrumentation cost?
#
# Builds the host simulation twice — once with rtarch_log() compiled in, once
# with RTARCH_DISABLE (the logging call returns immediately) — and times the
# same workload. The delta is the observer effect: ns per instrumented event.
#
# NOTE: this measures the HOST SIMULATION, not the QNX target. It answers
# "what does the logging call cost in the loop", which is the first question
# about any instrumentation. The on-target number needs the QEMU image.
#
# Usage: bash scripts/observer_effect.sh [runs] [mode]
#   runs  default 5
#   mode  default flawed

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SIM="$ROOT/target/linux_sim"
RUNS="${1:-5}"
MODE="${2:-flawed}"

FLAGS="-Wall -Wextra -O2 -D_GNU_SOURCE -DRTARCH_SIM -Iinclude -I../qnx8_demo/include"

build() {  # build <extra-cflags...>
    (cd "$SIM" && make clean >/dev/null 2>&1 && make CFLAGS="$*" >/dev/null 2>&1)
}

timed_run() {  # timed_run <output-log>
    local out="$1" t0 t1
    t0=$(date +%s%N)
    "$SIM/rtarch_sim" "$MODE" > "$out" 2>&1
    t1=$(date +%s%N)
    echo $(( (t1 - t0) / 1000000 ))   # ms
}

echo "=== observer-effect benchmark (host simulation, mode=$MODE, runs=$RUNS) ==="

build "$FLAGS"
with_total=0
for i in $(seq 1 "$RUNS"); do
    ms=$(timed_run /tmp/obs_with.log)
    with_total=$((with_total + ms))
done
with_avg=$((with_total / RUNS))

build "$FLAGS -DRTARCH_DISABLE"
without_total=0
for i in $(seq 1 "$RUNS"); do
    ms=$(timed_run /tmp/obs_without.log)
    without_total=$((without_total + ms))
done
without_avg=$((without_total / RUNS))

# restore the instrumented build
build "$FLAGS"

delta_ms=$((with_avg - without_avg))
events=$(grep -c "RTARCH v=1" /tmp/obs_with.log || true)
echo "instrumented : ${with_avg} ms avg"
echo "disabled     : ${without_avg} ms avg"
echo "delta        : ${delta_ms} ms over ${events} events"
if [ "$events" -gt 0 ] && [ "$delta_ms" -gt 0 ]; then
    echo "per event    : $(( delta_ms * 1000000 / events )) ns/event (upper bound; includes run variance)"
else
    echo "per event    : n/a (delta <= 0 or no events)"
fi
echo
echo "caveat: host simulation timing includes scheduler noise; treat the"
echo "per-event figure as an upper bound, not a precise cost."
