# RTArchitect

[![CI](https://github.com/hybirdvault-dot/rt-architect/actions/workflows/ci.yml/badge.svg)](https://github.com/hybirdvault-dot/rt-architect/actions/workflows/ci.yml)

**Deterministic-first QNX IPC architectural analysis.**

RTArchitect instruments QNX message passing (`MsgSend` / `MsgReceive` /
`MsgReply`), exports structured logs, and turns them into an evidence-backed
architectural analysis: a service interaction graph, real-time latency metrics,
and a deterministic rule engine that flags bottlenecks, priority inversion,
head-of-line blocking, queue-wait dominance and single points of failure.

> **QNX System Profiler is a microscope. RTArchitect is the architect.**

Every finding is produced by a deterministic rule and backed by explicit
evidence (observed values vs. configured thresholds). AI explanation is an
optional later layer — the tool never depends on it.

---

## Status

**Phase 1 — host analysis tool: complete and tested.**

- [x] Parser for the locked `RTARCH` v1 event schema (Threat-4 pre-filter)
- [x] Service interaction graph (NetworkX)
- [x] Node + edge real-time metrics (p50 / p95 / p99)
- [x] Deterministic 5-rule engine, ordered and deduplicated
- [x] Self-contained HTML report with a static SVG service graph
- [x] Typer + Rich CLI
- [x] `pytest` suite — 64 tests
- [x] Three scenarios: `brake_demo` (deadline 5 ms), `medical_pump` (deadline 2 ms), `industrial_robot` (deadline 1 ms)
- [x] Side-by-side comparison report (`rtarch compare`)
- [x] QNX 8.0 target instrumentation (`rtarch_ipc.h`) — API verified against the QNX 8.0 library reference
- [x] Five demo services with the flawed single-threaded `brake_controller`
- [x] Fixed variant: `brake_controller_fixed` (two threads, two named channels)
- [x] Host-side simulation that compiles the real C sources and runs the full pipeline
- [x] Second scenario (`medical_pump`) — same five rules, different topology
- [x] Optional AI explainer + output validator (5 s bound, deterministic fallback)
- [x] QNX prep scripts: QEMU boot, export dry-run, end-to-end smoke test
- [x] Devpost draft, third-party notices, contributing guide
- [x] **Real QNX 8.0 target** — SDP installed, licence activated, image built with `mkqnximage`, QNX 8.0.0 booted under QEMU
- [x] **Genuine `slog2` evidence** — 1655 real `RTARCH` events captured off the target; all five rules fire on the flawed log, `BOTTLENECK-001` clears on the fixed log
- [ ] Record the demo video and submit (Dec 15)

---

## Quick start

```bash
python3 -m venv .venv
.venv/bin/pip install -e .

# To run the tests and the linter/type-checker:
.venv/bin/pip install -e '.[dev]'
```

The base install is enough to run the analysis. The `.[dev]` extra adds
`pytest`; `ruff` and `mypy` are installed separately by the verification
harness, so without it `pytest` is not available.

```bash
# Analyze the flawed demo log
.venv/bin/rtarch analyze tests/golden/synthetic_flawed.log \
  --scenario scenarios/brake_demo.json \
  --output examples/reports/flawed_report.html

# Analyze the fixed demo log
.venv/bin/rtarch analyze tests/golden/synthetic_fixed.log \
  --scenario scenarios/brake_demo_fixed.json \
  --output examples/reports/fixed_report.html
```

Open the generated HTML report in a browser.

### CLI

```
Usage: rtarch [OPTIONS] COMMAND [ARGS]...

Commands:
  analyze   analyse one log and write an HTML report
  compare   put two logs side by side (flawed vs fixed)

rtarch analyze [OPTIONS] LOG_FILE
  --scenario, -s   Scenario config JSON (thresholds, deadline, critical path).
                   [default: scenarios/brake_demo.json]
  --output, -o     Output HTML report path. [default: report.html]
  --ai             Add optional AI explanations. Requires API_BASE_URL and
                   API_KEY; falls back to deterministic templates on failure.

rtarch compare [OPTIONS] FLAWED_LOG FIXED_LOG
  --scenario, -s   Scenario config JSON. [default: scenarios/brake_demo.json]
  --output, -o     Output HTML comparison path. [default: comparison.html]
```

`python -m rtarch analyze …` works identically to the `rtarch` console script.

The AI layer is optional and never required. Without `API_BASE_URL` / `API_KEY`
the tool behaves exactly as it did before the layer existed.

### End-to-end smoke test

```sh
bash scripts/smoke_test_qnx.sh sim    # host simulation
bash scripts/smoke_test_qnx.sh qnx    # real QNX; needs image + serial setup (currently TODO)
```

The smoke test asserts that the flawed log produces at least one critical
finding and that the fixed log clears `BOTTLENECK-001`.

### Before / after comparison

```sh
rtarch compare examples/logs/sim_flawed_slog2.txt \
              examples/logs/sim_fixed_slog2.txt \
              --scenario scenarios/brake_demo.json \
              --output examples/reports/comparison_report.html
```

A two-column report: findings cleared, p95 deltas, queue-wait deltas, and the
one finding that legitimately remains.

---

## QNX target

The QNX 8.0 C sources live in `target/qnx8_demo/`. They compile against the
real QNX SDP and emit the locked `RTARCH` format through `slog2`.

```
target/
├── qnx8_demo/          # the real QNX 8.0 services
│   ├── include/rtarch_ipc.h
│   ├── sensor_service/  perception_service/  brake_controller/
│   ├── telemetry_client/  diagnostics_client/
│   └── scripts/        # run_flawed_demo.sh, extract_slog2.sh
└── linux_sim/          # host-side simulation of the same sources
    ├── include/        # QNX-compatible slog2 / IPC headers
    ├── shim.c          # condition-variable implementation of QNX IPC
    └── run_sim.sh      # build, run, and analyse
```

### Build for QNX

```sh
source /opt/qnx800/qnxsdp-env.sh
cd target/qnx8_demo
make
```

### Run the host-side simulation (no QNX required)

```sh
bash target/linux_sim/run_sim.sh
```

This compiles the **real** service sources against a QNX compatibility shim,
runs them as threads, writes `examples/logs/sim_flawed_slog2.txt`, and analyses
it. It is a functional simulation — it validates the C sources, the log format
and the pipeline, but it is **not** QNX evidence. See
[docs/qnx_setup.md](docs/qnx_setup.md) for the real QEMU workflow.

---

## Real QNX evidence

A genuine QNX 8.0.0 target was built from the SDP (`mkqnximage`) and booted under
QEMU; the five services ran on the microkernel and 1655 real `RTARCH` events were
captured off the serial console.

| Metric | Flawed | Fixed |
|---|---|---|
| brake p95 processing | 10.19 ms | **0.35 ms** |
| perception→brake p95 queue wait | 7.88 ms [6.79, 8.59], n=201 | **0.83 ms** [0.76, 0.93] |
| findings | 8 | 6 |

Brackets are bootstrap 95% CIs (2000 resamples, seed 0); `n` is the sample count.
The report prints both next to every edge metric, so no estimate appears without
its interval.

All five rules fire on the flawed log; `BOTTLENECK-001` and the brake's
`CRITICAL-PATH-001` clear on the fixed log, while `SPOF-001` correctly remains —
splitting threads does not add redundancy. See
[docs/qnx_sdp_target.md](docs/qnx_sdp_target.md) for the full procedure and the
real numbers.

### Evidence of QNX use (claim → file)

| QNX facility | Where |
|---|---|
| Native message passing (`MsgSend`/`MsgReceive`/`MsgReply`, `ChannelCreate`, pulses) | `target/qnx8_demo/include/rtarch_ipc.h`, `target/qnx8_demo/*/main.c` |
| `slog2` registration and logging | `rtarch_ipc.h` (`slog2_register`, `SLOG2_INFO`); capture in `examples/logs/real_qnx_*.txt` |
| Real-time priorities and channels | `pthread_setschedparam(..., SCHED_FIFO, ...)`; two named channels (`rtarch/brake_fast`, `rtarch/brake_slow`) |
| Kernel lifecycle correctness | `MsgError(rcvid, ENOTSUP)` for unknown kinds; `_NTO_CHF_UNBLOCK`; pulse wake; bounded join |
| Target build and boot | `target/qnx8_demo/Makefile` + `common.mk` (`qcc`), QEMU target via `scripts/boot_qnx_qemu.sh` |
| Capture provenance | 1655 `RTARCH` events; each report footer carries source path, size and SHA-256 |

### How this differs from QNX System Profiler / Tracealyzer

SAT and Tracealyzer show a **timeline** of kernel events. RTArchitect reconstructs
the **service architecture** and returns **recomputable verdicts** — condition,
observed values, threshold — plus a controlled flawed-vs-fixed comparison. It is a
complementary layer: SAT explains *what the kernel did*, RTArchitect argues *what is
wrong with the design* and shows the evidence. The rule engine is
scenario-driven, so the same binary analyses any QNX system that emits `RTARCH`
events.

---

## External validity — it is not just our own demo

`examples/third_party/qnx_ipc_bench/` instruments a **third-party QNX example we
did not write** — [ApratimPhadke/QNX-IPC-Benchmark-Message-Passing-Demo](https://github.com/ApratimPhadke/QNX-IPC-Benchmark-Message-Passing-Demo),
MIT, a `name_attach`/`MsgSend`/`MsgReceive`/`MsgReply` client-server — using
**only `rtarch_ipc.h`**.

| Claim | Evidence |
|---|---|
| Code we did not write | Verbatim upstream copies in `original/` + MIT `LICENSE`; `diff` proves it |
| Instrumentation cost | **11 lines total** (6 + 5), every one an `rtarch_*` call — see `ATTRIBUTION.md` |
| Healthy app → no false positives | 8 requests → 24 events → **0 findings** |
| Load → real finding | 200 requests → 232 events → **`QUEUE-WAIT-001`** on `ipc_client -> ipc_server` (their server handles one request at a time) |
| Reproduce | `examples/third_party/qnx_ipc_bench/run_tier1.sh` |

The tool reconstructed a 2-service graph from code we did not author, stayed
silent on a healthy configuration, and fired on the real queue-wait the load
exposed. That is the negative-and-positive discriminative behaviour the labeled
benchmark measures (`bench/labeled_suite.py`).

---

## Live console + dashboard

Two live surfaces, both no-clone:

- **Interactive console** (terminal UI, 6 tools, AI agent, live TS engine recompute with parity check): https://rtarchitect-console-ui8p.zai-ai.site
- **Static verdict dashboard** (GitHub Pages, lightweight read-only): https://hybirdvault-dot.github.io/rt-architect/

The static dashboard is published from `docs/demo/` on every push (`.github/workflows/pages.yml`); `docs/demo/report.json` is regenerated by `scripts/make_demo_report.py` and carries each source log's SHA-256, so both surfaces are verifiably derived from the repo, not hand-edited.

## Deterministic auto-remediation v1 (`rtarch repair`)

No LLM. A **constrained library** maps a finding to exactly one known
refactoring, emits a unified diff, and verifies it with `git apply --check`:

```sh
rtarch analyze examples/logs/real_qnx_flawed_slog2.txt --scenario scenarios/brake_demo.json \
  --json verdict.json
rtarch repair verdict.json --patch repair.patch
# selection: split_server_channels → target/qnx8_demo/brake_controller/main.c
```

Library entries: `split_server_channels` (BOTTLENECK / HEAD-OF-LINE /
QUEUE-WAIT on the single-threaded server) and `raise_service_priority`
(CRITICAL-PATH, +5 PRIO). `SPOF-001` maps to `add_redundant_process`, which is
marked `NOT_AUTOMATED` — it needs a second binary and a supervisor, and the
tool says so rather than guessing. See `rtarch/repair.py`.

## CI gate: `--fail-on` + `--json` + exit codes

```sh
# gate a merge: fail if any critical architectural finding exists
rtarch analyze examples/logs/real_qnx_flawed_slog2.txt \
  --scenario scenarios/brake_demo.json -o report.html --fail-on critical
# exit 0 = pass, 1 = gate tripped or error, 2 = not run
```

```yaml
# .github/workflows/rtarch.yml — architecture gate on every PR
name: architecture-gate
on: [pull_request]
jobs:
  rtarch:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -e .
      - name: verdict (JSON + SARIF for code scanning)
        run: |
          rtarch analyze examples/logs/real_qnx_flawed_slog2.txt \
            --scenario scenarios/brake_demo.json \
            --fail-on critical --json verdict.json --sarif verdict.sarif \
            -o report.html
      - name: regression vs baseline
        if: always()
        run: |
          rtarch compare examples/logs/real_qnx_flawed_slog2.txt \
            examples/logs/real_qnx_fixed_slog2.txt \
            --scenario scenarios/brake_demo.json \
            --json regression.json --fail-on-new-critical -o comparison.html
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: rtarch-verdict, path: "verdict.json" }
      - uses: github/codeql-action/upload-sarif@v3
        if: always()
        with: { sarif_file: verdict.sarif }
```

Machine-readable compare:

```sh
rtarch compare baseline.log candidate.log --scenario scenarios/brake_demo.json \
  --json regression.json --fail-on-new-critical
# {"before": 8, "after": 6, "cleared": 2, "new": 0, "new_critical": 0, "regressed": 0}
# exit 1 if any NEW CRITICAL appears (a regression), 0 otherwise
```

## Benchmarks, uncertainty and gates

- **Bootstrap confidence intervals** on every edge p95 (2000 resamples, seed 0) —
  the report prints `12.64 [10.16, 14.85]`, `n=50`. A point estimate without its
  interval is not evidence.
- **Labeled scenario suite** (`bench/labeled_suite.py`): 10 scenarios with
  declared ground truth, including negatives where rules must *not* fire
  (healthy, high-load-but-meets-deadline, true redundancy). Current result:
  precision 1.00 / recall 1.00 per rule, 0 false positives, 0 misses. The
  SPOF-clears case (a second brake process) is one of the negatives.
- **Threshold sensitivity** (`scripts/threshold_sensitivity.py`): each threshold
  perturbed ±20% on the committed QNX capture. 5 of 7 are stable;
  `HEAD-OF-LINE-001` and the marginal `QUEUE-WAIT-001` findings move — the script
  prints which, so "arbitrary thresholds" is answered with data.
- **Metamorphic properties** (`tests/test_metamorphic.py`): time-shift, line-order
  and duration-scale invariance, re-run idempotence, truncation tolerance, and a
  negative-duration guard.
- **Event-loss detection** (schema v1.1 `seq` field): slog2 is a ring buffer, so a
  gap between consecutive sequence numbers is reported as loss
  (`parse_log_with_loss`) instead of being silently averaged away. v1.0 captures
  without `seq` report no loss.
- **Observer effect** (`scripts/observer_effect.sh`): the same workload with the
  instrumentation compiled in vs `RTARCH_DISABLE`. On the host simulation the
  delta is at the noise floor; the on-target number needs the QEMU image.
- **CI gate**: `rtarch analyze ... --fail-on critical` exits 1 on any critical
  finding and `--json` emits a machine-readable verdict with provenance
  (path, size, SHA-256). Exit codes: 0 pass, 1 gate tripped or error, 2 not run.

## Screenshots

| Flawed QNX 8.0 report — 8 findings | Fixed QNX 8.0 report — 6 findings; `SPOF-001` remains |
|---|---|
| ![Flawed QNX 8.0 report — 8 findings](docs/screenshots/report_flawed_findings.png) | ![Fixed QNX 8.0 report — 6 findings, SPOF-001 remains](docs/screenshots/report_fixed_findings.png) |

| Second scenario (`medical_pump`) | Before / after comparison |
|---|---|
| ![medical pump report](docs/screenshots/medical_pump_report.png) | ![before / after comparison — BOTTLENECK-001 cleared, SPOF-001 remains](docs/screenshots/report_comparison.png) |

| Service interaction graph |
|---|
| ![service graph](docs/screenshots/service_graph.svg) |

More captures live in [`docs/screenshots/`](docs/screenshots/), including the
host-simulation reports, the CLI transcript for both runs, and the project tree.

---

## Architecture

```
QNX 8.0 Target (QEMU)                        Linux Host (Python)
├── sensor_service ──MsgSend──→ perception   ├── parser.py    RTARCH events
├── perception_service ──MsgSend──→ brake    ├── graph.py     NetworkX DiGraph
├── brake_controller (FLAWED)                ├── metrics.py   p50/p95/p99
├── telemetry_client ──MsgSend──→ brake       ├── rules.py     5 deterministic rules
├── diagnostics_client ──MsgSend──→ brake    └── report.py    HTML + SVG graph
│                                            │
└── rtarch_ipc.h (slog2 → RTARCH events)     └── report.html
```

The pipeline is strictly one-directional:

```
raw slog2 → filter RTARCH → parse events → build graph → metrics → rules → report
```

---

## RTARCH event schema (LOCKED)

Every log line starts with `RTARCH` and uses `key=value` pairs:

```
RTARCH v=1 ts_ns=<ns> phase=<SEND|RECV|REPLY> trace_id=<id> msg_id=<id>
       src_pid=<pid> src_name=<service> dst_pid=<pid> dst_name=<service>
       msg_type=<type> prio=<priority>
```

| Field | Purpose |
|---|---|
| `ts_ns` | Nanosecond timestamp from `CLOCK_MONOTONIC` (never slog2's clock) |
| `phase` | `SEND` / `RECV` / `REPLY` — enables queue-wait and processing-time calculation |
| `trace_id` | Follows one request across services |
| `msg_id` | Matches the SEND/RECV/REPLY triple of one request |
| `prio` | QNX thread priority — enables priority-inversion detection |

Latency model:

```
queue_wait = RECV.ts_ns - SEND.ts_ns
processing = REPLY.ts_ns - RECV.ts_ns
total      = REPLY.ts_ns - SEND.ts_ns
```

---

## Rules

| Rule ID | Severity | Condition |
|---|---|---|
| `CRITICAL-PATH-001` | critical | A critical-path service's p95 processing exceeds the deadline |
| `BOTTLENECK-001` | critical | `in_degree > max_in_degree` **and** p95 processing exceeds `deadline × fraction` |
| `HEAD-OF-LINE-001` | warning | High-priority requests blocked **and** low-priority work ratio above threshold |
| `QUEUE-WAIT-001` | warning | p95 queue wait exceeds `queue_wait_ratio` of p95 total latency |
| `SPOF-001` | warning | A critical-path service has `in_degree > spof_min_in_degree` |

Findings are ordered by severity (critical → warning → info), then by node name,
then by rule ID. They are deduplicated by `(rule_id, node, title)` and numbered
sequentially in display order (`F-001`, `F-002`, ...).

---

## Scenario configuration

All thresholds live in scenario JSON — nothing about a specific service is
hardcoded in the analysis logic. Three scenarios ship in the repo:

| Scenario | Deadline | Critical path | Proves |
|---|---|---|---|
| `brake_demo` | 5 ms | sensor → perception → brake | the demo |
| `medical_pump` | 2 ms | sensor → pump → alarm | a different domain |
| `industrial_robot` | 1 ms | sensor → kinematics → motor | a tighter deadline |

```json
{
  "scenario": "brake_demo",
  "target": "QNX 8.0 QEMU",
  "deadline_ms": 5.0,
  "critical_path": ["sensor_service", "perception_service", "brake_controller"],
  "thresholds": {
    "max_in_degree": 2,
    "processing_deadline_fraction": 0.5,
    "low_priority_work_ratio": 0.4,
    "queue_wait_ratio": 0.5,
    "spof_min_in_degree": 2,
    "priority_threshold": 20,
    "blocked_queue_wait_ratio": 0.2
  }
}
```

`priority_threshold` splits traffic into high/low priority classes.
`blocked_queue_wait_ratio` defines a high-priority block as a queue wait longer
than `deadline_ms × ratio`.

---

## Tests

```bash
.venv/bin/python -m pytest
```

The suite covers the parser (including the RTARCH pre-filter and malformed
lines), metric correctness, all five rules firing on the flawed log, the fixed
log's remaining findings (including `SPOF-001`), report generation, and the CLI end-to-end.

Golden logs live in `tests/golden/`.

---

## Project structure

```
rt-architect/
├── target/
│   ├── qnx8_demo/           # QNX 8.0 C services (real target code)
│   └── linux_sim/           # host-side QNX IPC / slog2 simulation
├── rtarch/                  # Python analysis package
│   ├── parser.py            # RTARCH event parsing
│   ├── models.py            # Pydantic models
│   ├── graph.py             # NetworkX service graph
│   ├── metrics.py           # Node + edge metrics
│   ├── rules.py             # Deterministic rule engine
│   ├── report.py            # HTML report + static SVG graph
│   ├── scenario.py          # Scenario config loading
│   ├── cli.py               # Typer + Rich CLI
│   └── templates/
│       └── report.html.j2   # Jinja2 report template
├── scenarios/               # Scenario configs (thresholds, deadline)
├── tests/                   # pytest suite + golden logs
├── examples/                # example logs and generated reports
├── scripts/                 # QEMU boot, export dry-run, smoke test
└── docs/                    # architecture, schema, rules, trust model,
                             #   verification, QNX setup, Devpost draft
```

---

## Threat model

| Threat | Shield |
|---|---|
| Hardcoded toy objection | All config in scenario JSON; zero hardcoded service names |
| slog2 parsing fragility | `RTARCH` pre-filter; malformed lines are skipped, not fatal |
| AI JSON crash | AI layer isolated behind try/except + 5 s timeout + deterministic fallback |
| QNX/QEMU unavailable | Golden synthetic logs exercise the full pipeline on the host |
| Scope creep | Deterministic core ships first; AI is a separate phase |

---

## License

MIT. See [LICENSE](LICENSE).
