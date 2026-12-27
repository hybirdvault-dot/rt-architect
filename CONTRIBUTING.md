# Contributing to RTArchitect

## Quick start

```sh
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/python -m pytest          # the suite runs in under a minute
```

Everything below works without a QNX license or a QNX image.

## How to run the demo

**Host simulation (no QNX needed)**

```sh
bash target/linux_sim/run_sim.sh        # flawed demo  -> multiple critical findings
bash target/linux_sim/run_fixed_sim.sh  # fixed demo   -> queue waits collapse; host scheduler noise remains
bash scripts/smoke_test_qnx.sh sim      # currently FAILS: BOTTLENECK-001 still fires on the fixed sim log
```

**Real QNX 8.0 target**

```sh
source ~/qnx800/qnxsdp-env.sh
(cd target/qnx8_demo && make)
bash scripts/setup_qemu_local.sh
bash scripts/boot_qnx_qemu.sh qnx80-hdd.img
# inside the guest:
sh scripts/run_flawed_demo.sh
sh scripts/extract_slog2.sh
# back on the host:
.venv/bin/rtarch analyze /tmp/raw_slog2.txt -s scenarios/brake_demo.json -o report.html
```

## Project layout

```
rtarch/          Python analysis pipeline (parser -> graph -> metrics -> rules -> report)
target/qnx8_demo QNX 8.0 C services and the fixed variant
target/linux_sim host-side QNX IPC / slog2 simulation of those same sources
scenarios/       scenario JSON: deadline, critical path, thresholds
tests/           pytest suite and golden logs
examples/        example logs and generated reports
scripts/         QEMU, smoke-test and export helpers
docs/            architecture, schema, rules, verification, trust model
```

## Adding a scenario

A scenario is pure data. Copy `scenarios/brake_demo.json`, change the service
names, the deadline, the critical path and the thresholds, and add a matching
golden log under `tests/golden/`. No Python changes are required — that property
is the point of the design, and `tests/test_rules.py` asserts it.

## Adding a rule

1. Add a rule ID and severity to `rtarch/rules.py`.
2. Add a deterministic fallback template to `rtarch/ai.py`.
3. Add a threshold to the scenario JSONs that need it.
4. Add a test in `tests/test_rules.py`.

Rules must be deterministic functions of the metrics and the scenario. Never
read the clock, never use randomness, and never let a rule depend on the AI.

## The one rule that must never break

> **If AI is not working, ship without AI. Never ship without the rule engine.**

The AI layer is strictly optional. `--ai` must never change a finding, a number
or the exit status of the tool.

## Commit style

```
feat(parser): add RTARCH event parser
fix(graph): exclude REPLY events from edge construction
feat(target): add brake_controller_fixed
docs: add QNX setup guide
test: cover the medical_pump scenario
```

Commits are atomic: one logical change each, tests passing before push.

## Pull requests carry evidence

Every PR must contain, in its body:

1. **`## What changed`** — one paragraph, user-visible.
2. **`## Proof`** — the exact command you ran and the real pasted output in a
   fenced block. A claim without pasted output is a hope, not evidence.
3. A `CHANGELOG.md` entry for the change.

CI enforces all three (`scripts/pr_gates.sh`): a PR without them is red until
fixed. Maintainers can waive with the `skip-evidence` / `skip-changelog`
labels — Dependabot carries both because its PRs are the evidence.

If your PR adds or removes tests, run `python scripts/sync_readme_stats.py`
and commit the README change: the README's test-count claim is robot-written,
and CI rejects a hand-typed number that drifted.

The gates in one place:

| Gate | Where | What it catches |
| --- | --- | --- |
| Version sync | `scripts/check_version_sync.py` | pyproject.toml vs `rtarch/__init__.py` disagreeing |
| Hygiene | `scripts/hygiene_check.py` | caches, junk and binary blobs tracked in git |
| README stats | `scripts/sync_readme_stats.py --check` | hand-typed claims going stale |
| PR evidence | `scripts/pr_gates.sh` | proofs and changelog entries going missing |
| Bench budget | `bench/run_bench.py` | performance regressions |
| Secrets + deps | `security.yml` | leaked tokens; vulnerable dependencies |

## Code of conduct

Be direct, cite evidence, and never claim a finding the data does not support.
The tool's credibility is the product.
