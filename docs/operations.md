# Operations runbook

How to install, run, cut a release, and diagnose the failures an operator
actually hits. Everything here is copy-pasteable.

## Install

| Channel | Command | Notes |
| --- | --- | --- |
| PyPI | `pip install rtarchitect` | available once trusted publishing is enabled (below) |
| GitHub | `pip install git+https://github.com/hybirdvault-dot/rt-architect@v1.0.0` | always available |
| Docker | `docker run --rm -v "$PWD:/logs" ghcr.io/hybirdvault-dot/rt-architect analyze /logs/capture.txt -s /usr/local/share/rtarchitect/scenarios/brake_demo.json -o /logs/report.html` | `python:3.12-slim`, non-root |
| Source | `pip install -e '.[dev]'` | development, includes pytest |

First run, sixty seconds:

```sh
rtarch analyze examples/logs/real_qnx_flawed_slog2.txt -s scenarios/brake_demo.json -o report.html
```

then open `report.html` in a browser.

## Exit codes

| Code | Meaning | Typical cause |
| --- | --- | --- |
| 0 | analysis completed, gate not triggered (or `--fail-on never`) | success |
| 1 | gate violation or runtime error | findings at/above `--fail-on` severity; unreadable input before the typed-error taxonomy below |
| 2 | not run | QNX-only path invoked without a QNX host |

The typed error codes (`E_PARSE_*`, `E_LIMIT_*`, `E_INTEGRITY`, their exit
codes and remedies) are added with the streaming parser release — see
CHANGELOG.md.

## Failure triage

**Malformed log / many events skipped** — the CLI prints
`Parsed N RTARCH events (M malformed skipped)`. A handful skipped means
interleaved noise lines (harmless). If most events skip: the capture is not
UTF-8 text (`not valid text` error — re-extract over the serial console with
`scripts/extract_slog2.sh`), or the `v=` field is not `1` (the capture came
from an instrument header of a different vintage — re-instrument from
`target/qnx8_demo/include/rtarch_ipc.h`).

**QEMU target won't boot** — recovery order: `bash scripts/setup_qemu_local.sh`
(downloads fail loudly now), then `bash scripts/boot_qnx_qemu.sh qnx80-hdd.img`.
If the image boots to a shell but the demo doesn't run, check the licence
actually deployed (`docs/qnx_setup.md` paths A/B). A half-run prints
`NOT RUN` and exits 1 rather than pretending success.

**AI explainer times out** — expected behaviour under load: the call is
bounded at 5 s, the report falls back to the deterministic template and the
explanation is badged `[Fallback]`. Nothing about the verdict changes. If
every call times out, check `API_BASE_URL`/`API_KEY` and network egress; the
deterministic path needs neither.

**Report won't render or looks wrong** — check the log size and node count
first: the static SVG service graph stays readable to roughly 40 services;
beyond that the report is still correct but the graph area is dense. A
truncated HTML file means the output path was not writable or disk was full
— the CLI prints where it wrote.

## Supported versions

| Axis | Supported | Evidence |
| --- | --- | --- |
| Python | 3.10, 3.11, 3.12, 3.13 | CI matrix (`ci.yml`) runs the full suite on all four |
| QNX | 8.0.0 (SDP 8.0, mkqnximage QEMU target) | committed real-target captures + `docs/qnx_sdp_target.md` |
| OS | Linux (CI-verified); macOS expected to work (pure-Python deps) but not CI-tested | `ci.yml` |

## Releasing

One merge, one release. The discipline, not the volume:

1. Bump `version` in **`pyproject.toml`** and `__version__` in
   **`rtarch/__init__.py`** — `scripts/check_version_sync.py` fails CI if
   they disagree.
2. Add the `## [x.y.z]` section to `CHANGELOG.md` — the release job refuses
   to tag without it.
3. Merge to master. The `release` workflow notices the version no longer
   matches the latest tag, tags `v<x.y.z>`, and the tag push:
   builds sdist + wheel, smoke-installs the wheel, attaches both to the
   GitHub Release, builds and pushes
   `ghcr.io/hybirdvault-dot/rt-architect:<version>` + `:latest`.
4. For a manual cut (e.g. re-tagging after a reverted merge): run the
   `release` workflow with the version input — it verifies the tree first.

**Enabling PyPI (one-time, owner action):** on pypi.org → Publishing → add a
trusted publisher: project `rtarchitect`, owner `hybirdvault-dot`, repository
`rt-architect`, workflow `release.yml`, environment `pypi`. Then set the
repository variable `PYPI_TRUSTED_PUBLISHING=true`. The `pypi` job activates
on the next tag. Until then the PyPI badge shows "not found" — that is
honest; the GitHub + Docker channels work.

**Re-baselining the bench budget:** see `bench/README.md`. Budgets carry
headroom on purpose; loosening one is a deliberate act with a CHANGELOG
entry.

**Repository metadata (owner action, web UI):** About sidebar → description
("Deterministic-first QNX IPC architectural analysis"), topics
(`qnx`, `static-analysis`, `real-time`, `ipc`, `safety-critical`), website =
the Pages dashboard. The MCP/API surface used by automation cannot set
these.
