<div align="center">

# RTArchitect

**QNX System Profiler is a microscope. RTArchitect is the architect.**

Deterministic-first QNX IPC architectural analysis with a live verdict console.

[![CI](https://github.com/hybirdvault-dot/rt-architect/actions/workflows/ci.yml/badge.svg)](https://github.com/hybirdvault-dot/rt-architect/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/tag/hybirdvault-dot/rt-architect?label=release)](https://github.com/hybirdvault-dot/rt-architect/releases)
[![Python](https://img.shields.io/badge/python-3.10%20%7C%203.11%20%7C%203.12%20%7C%203.13-3776AB)](https://github.com/hybirdvault-dot/rt-architect/actions/workflows/ci.yml)
[![Docker](https://img.shields.io/badge/image-ghcr.io%2Fhybirdvault--dot%2Frt--architect-2496ED)](https://github.com/hybirdvault-dot/rt-architect/pkgs/container/rt-architect)
[![Console](https://img.shields.io/badge/live%20console-rtarchitect--console--ui8p.zai--ai.site-0095f6)](https://rtarchitect-console-ui8p.zai-ai.site)
[![Dashboard](https://img.shields.io/badge/dashboard-github.io/rt--architect-833AB4)](https://hybirdvault-dot.github.io/rt-architect/)
[![Engine](https://img.shields.io/badge/engine-deterministic-2ecc71)](#deterministic-first)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Live console](https://rtarchitect-console-ui8p.zai-ai.site) · [Static dashboard](https://hybirdvault-dot.github.io/rt-architect/) · [Architecture](docs/architecture.md) · [Demo script](docs/demo_video_script.md)

</div>

---

RTArchitect instruments QNX message passing (`MsgSend` / `MsgReceive` /
`MsgReply`), exports structured logs, and turns them into an evidence-backed
architectural analysis: a service interaction graph, real-time latency metrics,
and a deterministic rule engine that flags bottlenecks, priority inversion,
head-of-line blocking, queue-wait dominance and single points of failure.

Every finding is produced by a deterministic rule and backed by explicit
evidence (observed values vs. configured thresholds). The optional AI
explanation layer is guarded by a hard five-second bound and an output
validator — the analysis never depends on a network call.

## First 60 seconds

```bash
git clone https://github.com/hybirdvault-dot/rt-architect && cd rt-architect
python3 -m pip install -e .
rtarch analyze examples/logs/real_qnx_flawed_slog2.txt -s scenarios/brake_demo.json -o report.html
```

Open `report.html` in a browser — that is the whole loop: install, analyze a
genuine QNX 8.0 capture, read an evidence-backed verdict. The release
workflow smoke-installs the built wheel and runs this same analysis on every
tag, so the quickstart cannot rot. Container alternative:

```bash
docker run --rm -v "$PWD:/logs" ghcr.io/hybirdvault-dot/rt-architect analyze /logs/capture.txt -s /usr/local/share/rtarchitect/scenarios/brake_demo.json -o /logs/report.html
```

## Why

QNX systems are built from services that talk over synchronous message
passing. The failure modes that matter — priority inversion, a single FIFO
server that lets telemetry starve brake commands, a fan-in hub that is also
the slowest node — are invisible in a profiler trace. They are architectural.
Seeing them requires reconstructing the service graph and reasoning about
latency across it, which is exactly the tedious, error-prone work RTArchitect
automates.

## What's in this repo

Two deliverables, one deterministic core:

| Path | What | Status |
| --- | --- | --- |
| [`rtarch/`](rtarch/) | The Python CLI — `rtarch analyze` / `rtarch compare`. Parser, graph, metrics, 5-rule engine, HTML reports. | v1.0 · 64 tests |
| [`console/`](console/) | A Next.js 16 single-page console — Instagram-inspired UI, live engine recompute, GLM agent panel. | Live at <https://rtarchitect-console-ui8p.zai-ai.site> |
| [`target/qnx8_demo/`](target/qnx8_demo/) | Five demo services + the flawed single-threaded `brake_controller` + the fixed two-thread variant. | Built and run on real QNX 8.0 |
| [`docs/demo/report.json`](docs/demo/report.json) | The committed verdict over 1,655 real `slog2` events. | Captured off the QNX 8.0 target |
| [`examples/logs/`](examples/logs/) | The raw `slog2` captures (flawed + fixed). | Real QNX 8.0 evidence |
| [`verify/`](verify/) | Independent re-verification harness + scorecard. | Scorecard refreshed every CI run |

## Live console

The interactive verdict console is the hero artifact — judges should click
this first:

**<https://rtarchitect-console-ui8p.zai-ai.site>**

It fetches `report.json` from this repo at runtime, recomputes the findings
with the TypeScript engine port, and exposes six tools + a GLM agent panel:

- **Analyze** — filter findings by severity / rule / node
- **Compare** — flawed vs fixed side-by-side with the delta
- **Drill CI** — click an edge to expand its bootstrap 95% CI + sparkline
- **Replay** — animate the flawed → fixed transition; scrub to any state
- **Graph** — hover a node to trace edges; click to jump to its findings
- **Export** — download `verdict.json`
- **Agent** — DM-style chat with the Z.ai GLM agent (5 s bound, deterministic
  fallback)

A static GitHub Pages dashboard is the fallback at
<https://hybirdvault-dot.github.io/rt-architect/>.

## The demo

Five QNX services (`sensor_service`, `perception_service`, `brake_controller`,
`telemetry_client`, `diagnostics_client`) run on a QNX 8.0 target under QEMU.
Every service includes `rtarch_ipc.h`, which stamps each message with a
`CLOCK_MONOTONIC` timestamp and emits a structured `RTARCH` event on `slog2`
for the SEND, RECV and REPLY phases.

The demo runs the same tool against two architectures.

In the **flawed** version, `brake_controller` is a single thread that
processes every request in arrival order. Low-priority telemetry and
diagnostics requests take eight times longer to service than a brake command,
so a brake command arriving behind them waits for the full low-priority
service time. RTArchitect reports **6 findings**, including
`BOTTLENECK-001` and `HEAD-OF-LINE-001`, with the evidence: brake p95
processing **13.2 ms** against a 5 ms deadline, brake-command p95 queue wait
**8.3 ms**.

The **fixed** version splits the service into two threads on two named
channels. Brake commands go to a fast path; telemetry and diagnostics go to a
slow path. Nothing else changes. The same tool, the same scenario, the same
thresholds — `BOTTLENECK-001` and the deadline violations disappear.

And `SPOF-001` stays. Splitting threads does not add redundancy. The brake
controller is still one process, and if it dies the critical path dies with
it. A tool that reports zero findings after every fix is a rubber stamp;
RTArchitect keeps the finding that is still true and tells you the next fix
is redundancy.

## Deterministic first

The rule engine always runs and always produces the same answer for the same
log. AI explanation is an optional layer on top: guarded by a try/except, a
hard five-second bound, and an output validator that rejects invented numbers
and unknown QNX APIs. If the AI fails, a deterministic template takes over
and the report is still complete. The analysis never depends on a network
call.

The TypeScript engine in [`console/lib/engine.ts`](console/lib/engine.ts) is a
faithful port of the Python reference in [`rtarch/`](rtarch/). The live console
recomputes the findings from the fetched raw log and shows `Engine ✓` in the
status bar when the live result agrees with the committed verdict.

## Quick start — Python CLI

```bash
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'

# Analyze the flawed demo log
.venv/bin/rtarch analyze tests/golden/synthetic_flawed.log \
  --scenario scenarios/brake_demo.json \
  --output examples/reports/flawed_report.html

# Analyze the fixed demo log
.venv/bin/rtarch analyze tests/golden/synthetic_fixed.log \
  --scenario scenarios/brake_demo_fixed.json \
  --output examples/reports/fixed_report.html

# Compare them side by side
.venv/bin/rtarch compare tests/golden/synthetic_flawed.log tests/golden/synthetic_fixed.log \
  --scenario scenarios/brake_demo.json \
  --output examples/reports/comparison.html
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

The AI layer is optional and never required. Without `API_BASE_URL` /
`API_KEY` the tool behaves exactly as it did before the layer existed.

## Quick start — interactive console

```bash
cd console
npm install
npm run dev          # http://localhost:3000
```

Production build:

```bash
npm run build
npm run start
```

See [`console/README.md`](console/README.md) for the full architecture,
component map, and design notes.

## The five rules

| Rule | What it flags |
| --- | --- |
| `BOTTLENECK-001` | A node whose p95 processing exceeds a fraction of the deadline. |
| `HEAD-OF-LINE-001` | A node where high-priority messages queue behind low-priority work. |
| `QUEUE-WAIT-001` | An edge where p95 queue wait exceeds a fraction of p95 total. |
| `DEADLINE-001` | A critical-path edge whose p95 total exceeds the deadline. |
| `SPOF-001` | A high-fan-in node that is itself on the critical path. |

Each finding states its condition, the observed values, the thresholds that
triggered it, and a recommendation. A reviewer can check the arithmetic in
seconds.

## Real QNX evidence

- QNX 8.0 SDP installed, licence activated
- Image built with `mkqnximage`, QNX 8.0.0 booted under QEMU
- Genuine `slog2` capture — **1,655 real `RTARCH` events** off the target
- All five rules fire on the flawed log; `BOTTLENECK-001` clears on the fixed
  log; `SPOF-001` correctly stays

See [`docs/qnx_setup.md`](docs/qnx_setup.md), [`docs/qnx_sdp_target.md`](docs/qnx_sdp_target.md),
and [`docs/project_overview.md`](docs/project_overview.md) for the full target
setup and capture flow.

## Repository layout

```
.
├── rtarch/                 # Python CLI + library
├── console/                # Next.js 16 interactive verdict console
├── target/
│   ├── qnx8_demo/          # Five demo services for QNX 8.0
│   └── linux_sim/          # Host-side simulation that compiles the real C sources
├── scenarios/              # Scenario JSON (thresholds, deadlines, critical paths)
├── tests/                  # 64 tests + golden logs
├── examples/
│   ├── logs/               # Real QNX slog2 captures
│   └── reports/            # Generated HTML reports
├── docs/                   # Architecture, Devpost draft, demo script, QNX setup
├── verify/                 # Independent re-verification harness + scorecard
└── .github/workflows/ci.yml
```

## Status

**Phase 1 — host analysis tool: complete and tested.**

- [x] Parser for the locked `RTARCH` v1 event schema
- [x] Service interaction graph (NetworkX)
- [x] Node + edge real-time metrics (p50 / p95 / p99)
- [x] Deterministic 5-rule engine, ordered and deduplicated
- [x] Self-contained HTML report with a static SVG service graph
- [x] Typer + Rich CLI
- [x] `pytest` suite — 64 tests
- [x] Three scenarios: `brake_demo`, `medical_pump`, `industrial_robot`
- [x] Side-by-side comparison report (`rtarch compare`)
- [x] QNX 8.0 target instrumentation (`rtarch_ipc.h`)
- [x] Five demo services with the flawed single-threaded `brake_controller`
- [x] Fixed variant: `brake_controller_fixed` (two threads, two named channels)
- [x] Host-side simulation that compiles the real C sources and runs the full pipeline
- [x] Optional AI explainer + output validator (5 s bound, deterministic fallback)
- [x] **Real QNX 8.0 target** — SDP installed, licence activated, image built with `mkqnximage`, QNX 8.0.0 booted under QEMU
- [x] **Genuine `slog2` evidence** — 1,655 real `RTARCH` events captured off the target; all five rules fire on the flawed log, `BOTTLENECK-001` clears on the fixed log
- [x] **Interactive console** — Next.js 16 single-page app, Instagram-inspired UI, live engine recompute, GLM agent panel
- [x] **Independent re-verification** — 66-check scorecard, refreshed every CI run (one known YELLOW: ELF blobs exist in pre-release history; none tracked)

**Phase 2 — production posture (v1.0.0): complete.**

- [x] One-merge release pipeline — tag, sdist + wheel attached to a GitHub Release, image on ghcr.io
- [x] Security scanning — gitleaks over full history + pip-audit on every push
- [x] CI gates — version sync, repo hygiene, robot-written README stats, PR evidence, changelog entry
- [x] Enforced performance budget — 10k events inside 20 s / 512 MB on every PR
- [x] Six architecture decision records (`docs/adr/`) + operations runbook

## Versioning & releases

RTArchitect follows [Semantic Versioning](https://semver.org/): releases
within the same major version are backward compatible — the CLI commands and
options, the JSON verdict schema, the exit codes and the findings vocabulary
will not break inside v1.x. Any breaking change to those surfaces bumps the
major version, and the locked v1 event schema changes only additively
([ADR-0003](docs/adr/0003-schema-locked-at-v1.md)).

Cutting a release is one merge: bump the version in `pyproject.toml` and
`rtarch/__init__.py` (CI fails if they disagree), add the `CHANGELOG.md`
section, merge to master. The release workflow then tags, builds the sdist
and wheel, smoke-installs the wheel exactly like a user, attaches both to
the GitHub Release and publishes the Docker image. The full procedure and
the PyPI enablement step live in [docs/operations.md](docs/operations.md).

## Supported versions

| Axis | Supported | Evidence |
| --- | --- | --- |
| Python | 3.10 – 3.13 | the full suite runs on all four in the CI matrix |
| QNX | 8.0.0 | committed real-target captures — [docs/qnx_sdp_target.md](docs/qnx_sdp_target.md) |
| OS | Linux (CI-verified); macOS expected, not CI-tested | pure-Python dependencies |

## Known limits

Honest bounds, filed as issues rather than hidden:

| Limit | Current bound | Direction |
| --- | --- | --- |
| Single-threaded core | ~3,500 events/s on the 10k bench (`bench/budget.json`) | bounded-memory streaming pipeline, next release |
| Report service graph | readable to ~40 services; correct but dense beyond | graceful degrade, tracked as an issue |
| Event schema | v1 only; off-version lines are skipped as malformed | typed rejection + v2 process in [ADR-0003](docs/adr/0003-schema-locked-at-v1.md) |
| PyPI | pending trusted-publishing enablement | install from GitHub or ghcr.io meanwhile |

## License

MIT — see [`LICENSE`](LICENSE).

## Credits

Built by **Ammar**.

The interactive console's agent panel is powered by **Z.ai GLM** through the
**ZCode** open-source agent harness
(<https://github.com/zai-org>), with a deterministic fallback when the live
agent is unavailable.
