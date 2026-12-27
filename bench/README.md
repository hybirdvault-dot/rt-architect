# Bench

Enforced performance budgets, so the README's perf claims are measured
rather than vibes. Two pieces:

| File | Role |
| --- | --- |
| `gen_log.py` | Deterministic synthetic capture generator (flawed `brake_demo` topology, byte-identical output per `--events`) |
| `run_bench.py` | Runs `rtarch analyze` over a generated log, measures wall time + peak RSS, fails over `budget.json` |

`labeled_suite.py` (precision/recall over labeled scenarios) lives here too;
it is a correctness benchmark, not a performance one.

## Recorded budget

| Events | Wall time (this machine) | Budget wall | Budget RSS | Enforced |
| --- | --- | --- | --- | --- |
| 10,000 | 2.87 s | 20 s | 512 MB | every PR (`bench.yml`) |

Measured 2026-12-25 on the development sandbox (Python 3.12, warm cache);
GitHub runners are slower, hence ~7x headroom. The 1M-event budget is added
together with the bounded-memory streaming pipeline (see CHANGELOG.md) and is
enforced by the nightly job.

## Re-baselining

Budgets are headroom, not records. To change one deliberately:

1. Run `python bench/run_bench.py --events <N> --log /tmp/bench.log`.
2. Copy the measured numbers into `budget.json` with headroom and a reason.
3. Mention the change in `CHANGELOG.md`.

A silent budget loosening is a performance regression wearing a disguise.
