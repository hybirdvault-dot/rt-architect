# Demo video — 90 seconds (shoot list)

Everything below is command-derived; every number matches `docs/demo/report.json`.
Record in one session from the committed capture so the provenance SHA-256 is stable.
No copyrighted music, no third-party logos, English, publish as Public.

---

**0:00–0:15 — Hook.**
Screen: the flawed finding card.
> "A brake command waited **12.64 ms** behind a diagnostics request — against a 5 ms
> deadline. Priority inversion, the bug class that hit Mars Pathfinder. Here is the
> proof." Show: `BOTTLENECK-001` / `CRITICAL-PATH-001` cards with condition, observed
> value, threshold.

**0:15–0:30 — It is real QNX.**
QEMU boot, `uname -sr` → `QNX 8.0`, `pidin`, `slog2info` streaming `RTARCH` events.
One line: "1655 events captured off the microkernel — SHA-256 in the report."

**0:30–0:50 — The pipeline.**
One command → HTML report; click a finding; recompute it from the log on screen.
> "Condition, observed values, threshold. Recompute it yourself."

**0:50–1:10 — The A/B, and the finding that survives.**
Flawed vs fixed table: brake p95 **10.19 → 0.35 ms**, queue waits collapse. Then hold
on `SPOF-001`:
> "Two channels, still one process — so the tool keeps the finding that is still
> true. It does not rubber-stamp fixes."

**1:10–1:25 — The bug story.**
The fixed controller would not die on SIGINT. Show the fix (unblock channel + pulse
wake + bounded join) and clean shutdown **on the target**. Then the harness:
`verify/run_verify.py` GREEN → apply a mutation → it goes RED.

**1:25–1:40 — CI gate and the repair loop.**
GitHub Action red on a bad capture; `rtarch repair` prints the patch;
`git diff` of `split_server_channels`; green again. `--json` verdict + SARIF in code
scanning.

**1:40–1:55 — AI with a leash.**
The validator rejecting an invented number and an unknown QNX API; cached demo works
with no API key. `rtarch repair` is a constrained library, not a model.

**1:55–2:00 — Close.**
> "Architecture verdicts for real-time systems — with evidence. Built on QNX 8.0."
Repo URL + the hosted dashboard link.

---

**Pre-record checklist**
- [ ] `pytest -q` green (64 tests)
- [ ] `verify/run_verify.py` GREEN
- [ ] `scripts/smoke_test_qnx.sh sim` PASSED
- [ ] six screenshots re-captured from `docs/demo/report.json`
- [ ] all on-screen numbers match `docs/demo/report.json`
- [ ] `docs/demo/report.json` SHA-256 unchanged during the shoot
