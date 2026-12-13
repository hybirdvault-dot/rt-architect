# RTArchitect — Devpost submission draft

> **Tagline:** QNX System Profiler is a microscope. RTArchitect is the architect.

---

## Project description

A QNX System Profiler shows you *what happened*. RTArchitect tells you *what is
wrong with the architecture*.

RTArchitect is a deterministic-first QNX IPC architectural analysis tool. It
instruments the QNX message-passing layer, exports a structured event log, and
turns that log into an evidence-backed architectural verdict: a service
interaction graph, real-time latency metrics, and a rule engine that names the
actual structural problem — a bottleneck, head-of-line blocking, queue-wait
dominance, a missed critical-path deadline, or a single point of failure.

Every finding states its condition, the observed values and the thresholds that
triggered it. There is no "the AI thinks maybe…". A reviewer can check the
arithmetic in seconds.

### The problem

QNX systems are built from services that talk over synchronous message passing.
The failure modes that matter — priority inversion, a single FIFO server that
lets telemetry starve brake commands, a fan-in hub that is also the slowest node
— are invisible in a profiler trace. They are architectural. Seeing them
requires reconstructing the service graph and reasoning about latency across
it, which is exactly the tedious, error-prone work RTArchitect automates.

### How it works

Five QNX services (`sensor_service`, `perception_service`, `brake_controller`,
`telemetry_client`, `diagnostics_client`) run on a QNX 8.0 target under QEMU.
Every service includes `rtarch_ipc.h`, which stamps each message with a
`CLOCK_MONOTONIC` timestamp and emits a structured `RTARCH` event on `slog2` for
the SEND, RECV and REPLY phases.

On a Linux host, the tool filters those events out of the raw slog2 capture,
parses them into typed models, builds a directed service graph, computes
per-node and per-edge p50/p95/p99 latency, and runs a deterministic rule engine.
The result is a self-contained HTML report with a static SVG service graph, the
findings and their evidence, and the full metric tables. No JavaScript, no
external assets.

### The demo

The demo runs the same tool against two architectures.

In the flawed version, `brake_controller` is a single thread that processes
every request in arrival order. Low-priority telemetry and diagnostics requests
take eight times longer to service than a brake command, so a brake command
arriving behind them waits for the full low-priority service time. On the genuine
QNX 8.0 capture RTArchitect reports eight findings, including `BOTTLENECK-001`,
`HEAD-OF-LINE-001`, and three `QUEUE-WAIT-001` findings, with the evidence: brake
p95 processing 10.19 ms against a 5 ms deadline, and a diagnostics→brake p95 queue
wait of 12.64 ms (n=50).

The fixed version splits the service into two threads on two named channels.
Brake commands go to a fast path; telemetry and diagnostics go to a slow path.
On the same scenario and thresholds, the brake controller's `CRITICAL-PATH-001`
clears and the queue waits collapse (diagnostics→brake 12.64 ms → 0.99 ms).

And `SPOF-001` stays. Splitting threads does not add redundancy. The brake
controller is still one process, and if it dies the critical path dies with it.
A tool that reports zero findings after every fix is a rubber stamp; RTArchitect
keeps the finding that is still true and tells you the next fix is redundancy.

### Why deterministic first

The rule engine always runs and always produces the same answer for the same
log. AI explanation is an optional layer on top: guarded by a try/except, a hard
five-second bound, and an output validator that rejects invented numbers and
unknown QNX APIs. If the AI fails, a deterministic template takes over and the
report is still complete. The analysis never depends on a network call.

### Generality

Nothing about the demo services is hardcoded. Deadlines, critical paths,
thresholds and the service topology come from a scenario JSON file. The same
binary analyses any QNX system that emits `RTARCH` events — demonstrated by a
second scenario, `medical_pump`, which fires the same five rules on a completely
different topology (`pump_controller`, `alarm_service`, `logging_client`,
`config_client`, `calibration_client`).

### External validity

The generality claim is not limited to the author's own scenarios. A
third-party, MIT-licensed QNX IPC benchmark (`examples/third_party/qnx_ipc_bench`)
was instrumented with **11 lines** of `rtarch_ipc.h` — and nothing else. On a
healthy configuration RTArchitect reports **zero findings**; under load it fires
`QUEUE-WAIT-001`, the same rule as on the demo services, on code the tool's
author did not write. The original source and its LICENSE are preserved verbatim
under `examples/third_party/qnx_ipc_bench/original/`, and the full attribution
and run instructions are in `ATTRIBUTION.md`. This is the strongest answer to
"does it only work on your own toy services?": no, it correctly classifies both
clean and load-stressed behaviour on a real third-party QNX program.

### Live console + dashboard

The verdict ships as two live surfaces — no clone required:

- **Interactive console (terminal UI, all tools, AI agent):** https://rtarchitect-console-ui8p.zai-ai.site — filter findings by severity/rule/node, compare flawed-vs-fixed side by side, drill any edge metric into its bootstrap 95% CI, replay the flawed→fixed fix, export the verdict JSON, explore the interactive service graph, and ask the analysis agent questions. The deterministic engine is ported to TypeScript and recomputes every finding live in the browser from the committed capture (parity verified: 8 flawed / 6 fixed findings, every edge metric to 3 decimals).
- **Static verdict dashboard (GitHub Pages):** https://hybirdvault-dot.github.io/rt-architect/ — the lightweight read-only view.

Every number (8 flawed findings → 6 fixed, brake p95 10.19 ms, diagnostics→brake queue wait 12.64 ms → 0.99 ms, 1655 events) is recomputed from the committed capture by the deterministic engine, and every edge metric carries a bootstrap 95% CI. The source log's SHA-256 is in `report.json`, so both surfaces are verifiably derived from the repo, not hand-edited.

### Tech stack

QNX 8.0 · C · slog2 · MsgSend/MsgReceive/MsgReply · Python 3.10+ · Pydantic ·
NetworkX · Jinja2 · Typer · Rich · pytest

### License

MIT. See [LICENSE](../LICENSE).

### Status

The real QNX 8.0 target is complete: an SDP-built image was booted under QEMU,
genuine `slog2` evidence was captured, and the flawed/fixed reports were generated
from it. Remaining: record the demo video and submit by Dec 15.

---

## Devpost "Built with" tags

```
QNX 8.0
C
Python
NetworkX
Pydantic
Jinja2
Typer
Rich
pytest
QEMU
```

## Devpost "What I learned" (suggested angle)

> Profiling shows you a symptom; architecture analysis shows you the disease.
> The hard part was not the graph or the metrics — it was making every finding
> reproducible and checkable, so that a reviewer never has to take the tool's
> word for anything.
