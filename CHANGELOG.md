# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

Nothing yet. The next release starts here.

## [1.0.0] - 2026-12-25

The first production release: release engineering, security scanning, CI
gates, architecture records and an operations runbook around the existing
deterministic core. No analysis behaviour changed in this release.

### Added

- One-merge release pipeline (`.github/workflows/release.yml`): bump the
  version, add this changelog section, merge — the workflow tags `v<version>`
  and builds sdist + wheel, smoke-installs the wheel like a user, attaches
  both to the GitHub Release, and publishes
  `ghcr.io/hybirdvault-dot/rt-architect` on every tag. Manual `workflow_dispatch`
  cut included.
- PyPI trusted-publishing job, gated on the `PYPI_TRUSTED_PUBLISHING` repo
  variable until the publisher is configured on pypi.org
  (docs/operations.md) — no tokens in the repo, ever.
- `Dockerfile` (python:3.12-slim, `pip install .`, `ENTRYPOINT ["rtarch"]`,
  non-root user) + `.dockerignore`.
- Security scanning on every push and PR: gitleaks (full history) and
  pip-audit (`security.yml`).
- CI gates (`ci.yml`): version-sync (pyproject.toml vs `rtarch/__init__.py`),
  repository hygiene (no caches/junk/binary blobs tracked), README stats
  drift. The README test-count is now robot-written
  (`scripts/sync_readme_stats.py`): hand-typed numbers fail CI, the robot
  commits corrections on master.
- PR evidence gate: every PR must state what changed and paste the proving
  command + real output, and touch this file (labels `skip-evidence` /
  `skip-changelog` waive; Dependabot carries both by design).
- Bench budget gate (`bench.yml` + `bench/budget.json` + `bench/gen_log.py` +
  `bench/run_bench.py`): the 10k-event pipeline must stay inside 20 s wall /
  512 MB RSS on every PR — perf claims become enforced claims.
- Maintenance bots: Dependabot (pip, GitHub Actions, Docker), stale-closer
  and issue-lock (`stale.yml`).
- Six architecture decision records under `docs/adr/`: NetworkX over
  igraph/Graphviz (0001), exactly five rules and the bar for a sixth (0002),
  the locked v1 schema and the v2 process (0003), the stdlib-pure core and
  its five earned exceptions (0004), AI as optional validated explainer
  (0005), and the typing posture — the frozen-modules debt is lifted and
  mypy stays blocking (0006).
- `docs/operations.md`: install matrix, exit codes, failure triage runbook
  (malformed log, QEMU boot, AI timeout, report rendering), supported
  versions, release procedure, PyPI/About enablement steps.
- Issue templates: bug report (with log excerpt + schema version), feature
  request, rule proposal (evidence bar from ADR-0002); PR evidence template.
- Python 3.13 added to the CI matrix; pytest now runs with a 70% coverage
  floor (`--cov-fail-under=70`).

### Changed

- CI matrix is now 3.10 / 3.11 / 3.12 / 3.13; ruff and mypy remain blocking.
- `pyproject.toml`: dev extras gain `pytest-cov` and `hypothesis`; package
  metadata gains project URLs and classifiers for the PyPI listing.
- The stale pyproject comment claiming "eight modules … excluded from typing
  rules" is removed — all 16 modules pass mypy since the P0 pass; the
  posture is documented in ADR-0006 instead of a comment.
- README: corrected the stale "54 tests" claims to the live count (64) and
  added the release/versioning contract, supported-versions matrix and
  known-limits table. Numbers there are robot-maintained from now on.

## [0.1.0] - 2026-11-22

The development release: the full deterministic pipeline, three scenarios,
the real QNX 8.0 capture, the verification harness and the interactive
console. Grouped from the first 53 commits.

### Added

- **Core pipeline** — `rtarch/` parser (locked RTARCH v1 schema, Threat-4
  marker shield, non-UTF-8 rejection), service graph (NetworkX), node/edge
  real-time metrics (nearest-rank p50/p95/p99), the five-rule deterministic
  engine, Jinja HTML reports with provenance footers and byte-determinism,
  Typer/Rich CLI (`analyze`, `compare`, later `repair`).
- **Scenarios & evidence** — `brake_demo` (flawed + fixed), `medical_pump`,
  `industrial_robot` golden logs; five real QNX 8.0 services
  (`target/qnx8_demo/`), the fixed two-thread brake variant, host simulation
  (`target/linux_sim/`) compiling the same C sources.
- **Real QNX 8.0 evidence** — bootable QEMU target built from the SDP via
  `mkqnximage`; 1,655 genuine slog2 events captured over serial; all five
  rules fire on the flawed capture, four clear on the fixed one (SPOF-001
  correctly stays); two real capture bugs found and fixed (16 KB slog2 ring
  wrapping, pulse traffic logged as requests).
- **Rigor round** — bootstrap 95% confidence intervals (seeded, N=2000);
  `--json` verdicts with provenance, `--fail-on` gates and documented exit
  codes; SARIF 2.1.0 export; machine-readable compare with
  `--fail-on-new-critical`; OTLP/JSON export (`--export-otel`); deterministic
  repair suggestions (`rtarch repair`); schema v1.1 `seq` field with
  ring-buffer loss reporting; metamorphic property tests; labeled benchmark
  suite (precision/recall 1.00/1.00 per rule); threshold-sensitivity analysis
  (5/7 thresholds stable at ±20%).
- **AI layer (optional)** — `--ai` explainer with a 5 s hard bound and an
  output validator that rejects invented numbers and hallucinated QNX APIs;
  deterministic template fallback ([ADR-0005](docs/adr/0005-ai-optional-behind-validated-fallback.md)).
- **Verification harness** — `verify/`, six layers, 65 checks, exit
  0/1/2, wired into CI; independent scorecard regenerated per run.
- **Console** — Next.js 16 Instagram-inspired verdict console (live engine
  recompute, six tools, GLM agent panel with deterministic fallback), plus
  the static GitHub Pages dashboard over the committed report.json.
- External validity: a third-party MIT QNX IPC benchmark instrumented with
  11 lines of `rtarch_ipc.h` classifies correctly (healthy → 0 findings,
  load → QUEUE-WAIT-001).

### Fixed

- `rtarch` help listed a missing `analyze` subcommand; the Quick Start now
  works verbatim on a fresh clone.
- AI-output validator: rejects invented/distorted numbers (token-boundary
  matching), hallucinated APIs (allowlist), and scans the finding's
  evidence field, not only `observed`.
- Both brake controllers shut down on SIGINT/SIGTERM (shared shutdown flag,
  `_NTO_CHF_UNBLOCK`, pulse wake, bounded join, `MsgError(rcvid, ENOTSUP)`
  on unknown kinds) — verified on real QNX 8.0.
- The documented slog2 quote existed in no log; replaced with a real
  captured line.
- Queue-wait findings deduplicated per edge; node p95 pooled over incoming
  samples; A/B demo variants differ only by the thread split.
- Reports embed repo-relative provenance and reproduce byte-identically
  across machines; parser rejects truncated `msg_type` and scenario JSON is
  validated on load.
- The simulator no longer hands out rcvid 0 (pulse look-alike) — the brake
  guard hang in CI is gone.
- Unknown-kind clients get ENOTSUP in ~250 µs instead of a ~12 s hang
  (MsgError moved to the unknown-kind branch).
- ELF build blobs stripped from git history; governance files
  (LICENSE/CONTRIBUTING/SECURITY/CHANGELOG) added; ruff + mypy clean with a
  pinned lockfile.
