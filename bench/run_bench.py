"""Enforce the performance budget in ``bench/budget.json``.

Runs ``rtarch analyze`` over a freshly generated synthetic log, measures
wall-clock time and peak RSS of the child, and fails the run when either
exceeds the recorded budget.  Performance claims in the README are drawn from
these runs — "measured", not vibes.

Budgets are headroom, not records: ~5x the observed wall time on a quiet
machine, so the gate catches regressions without failing on runner noise.
Re-baselining is a deliberate act — run this script, copy the measured
numbers into budget.json with justification, and mention it in CHANGELOG.md.
"""

import argparse
import json
import resource
import subprocess
import sys
import time
from pathlib import Path

BENCH = Path(__file__).resolve().parent
REPO = BENCH.parent
sys.path.insert(0, str(BENCH))

import gen_log


def measure(events: int, log_path: Path) -> dict:
    gen_log.generate(events, log_path)
    cmd = [
        sys.executable, "-m", "rtarch", "analyze", str(log_path),
        "-s", str(REPO / "scenarios" / "brake_demo.json"),
        "-o", "/tmp/bench_report.html",
        "--json", "/tmp/bench_verdict.json",
    ]
    start = time.perf_counter()
    subprocess.run(cmd, cwd=REPO, check=True, capture_output=True, text=True)
    wall_seconds = time.perf_counter() - start
    peak_rss_mb = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024
    return {"events": events, "wall_seconds": round(wall_seconds, 3),
            "peak_rss_mb": round(peak_rss_mb, 1)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--events", type=int, required=True,
                        help="budget key (e.g. 10000) — generates ~that many events")
    parser.add_argument("--log", type=Path, default=Path("/tmp/bench_log.txt"),
                        help="where to write the generated log")
    args = parser.parse_args()

    budget = json.loads((BENCH / "budget.json").read_text(encoding="utf-8"))
    key = str(args.events)
    if key not in budget:
        print(f"::error::no budget recorded for {key} events in bench/budget.json")
        return 1

    result = measure(args.events, args.log)
    limit = budget[key]
    ok_wall = result["wall_seconds"] <= limit["max_wall_seconds"]
    ok_rss = result["peak_rss_mb"] <= limit["max_rss_mb"]

    print(f"events           : {result['events']}")
    print(f"wall time        : {result['wall_seconds']} s "
          f"(budget {limit['max_wall_seconds']} s) {'OK' if ok_wall else 'OVER'}")
    print(f"peak RSS         : {result['peak_rss_mb']} MB "
          f"(budget {limit['max_rss_mb']} MB) {'OK' if ok_rss else 'OVER'}")

    if not (ok_wall and ok_rss):
        print("::error::performance budget exceeded — see bench/README.md "
              "(re-baseline only with justification in CHANGELOG.md)")
        return 1
    print("budget OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
