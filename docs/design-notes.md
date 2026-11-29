# Hostile Q&A — the questions a judge will actually ask

Written to be read before the demo. Every answer names the file or command that
backs it. Where the honest answer is "it's tuned", it says so.

---

**Q1. "Why not just use the QNX System Profiler (SAT) or Tracealyzer?"**
SAT shows a timeline of kernel events; Tracealyzer shows a trace. Both need a
human to interpret. RTArchitect reconstructs the **service architecture** and
returns **verdicts you can recompute** — condition, observed values, threshold —
plus a controlled flawed-vs-fixed comparison. It is a complementary layer, not a
replacement: SAT explains *what the kernel did*, RTArchitect argues *what is
wrong with the design*. Tier 2 would let it consume SAT's kernel traces directly.
See `README.md` → "How this differs from QNX System Profiler / Tracealyzer".

**Q2. "Doesn't QNX priority inheritance already solve priority inversion?"**
No — inheritance is an opt-in **mutex** protocol (`pthread_mutexattr_setprotocol`,
`PTHREAD_PRIO_INHERIT`). It boosts a lock *holder* when a higher-priority thread
blocks on that lock. It cannot preempt a handler that is already running. And
`MsgReceive` queues are sender-priority ordered, so our flaw is not queue
ordering either: it is that one thread can only process one request at a time.
Full answer with the timing diagram: `docs/priority-inheritance.md`.

**Q3. "It only analyzes a demo you wrote yourself."**
True today. The instrumentation requires `rtarch_ipc.h`, so validity is
demonstrated on our own services plus three topologies. The fix is to instrument
an existing QNX sample and show a real finding — that is the known next step,
not a hidden one. What is *not* circular: the rules, the metrics and the
harness are all exercised against **negatives** (`bench/labeled_suite.py` has
healthy and meets-deadline scenarios where nothing must fire) and the
percentile/metric code is cross-checked independently.

**Q4. "n=50 and TCG noise — can I trust the p95?"**
Read the interval, not the point: `12.64 [10.16, 14.85], n=50`. The telemetry
edge is the honest worst case at `[2.18, 11.80], n=100`. The report prints the
interval next to every edge metric, and `docs/rules.md` records which verdicts
are threshold-sensitive. On the host simulation the observer effect is at the
noise floor (`scripts/observer_effect.sh`); the on-target number needs QEMU.

**Q5. "Your thresholds are arbitrary."**
Partly. `docs/rules.md` → "Threshold rationale" states which are principled
(ratios, counts) and which were chosen to separate the demos, and
`scripts/threshold_sensitivity.py` shows verdict stability under ±20%: five of
seven are stable; `HEAD-OF-LINE-001` and the marginal `QUEUE-WAIT-001` findings
move. That is the honest answer: the *structural* findings are robust, the
marginal timing ones are not, and the tool says which is which.

**Q6. "The 'fixed' brake controller still has a critical finding."**
Correct, and it is the point: the brake's `CRITICAL-PATH-001` clears and the queue
waits collapse, but `SPOF-001` remains because two threads in one process is not
redundancy. A tool that reports zero findings after every "fix" is a rubber stamp.
`bench/labeled_suite.py` includes the true-redundancy case where `SPOF-001`
**does** clear.

**Q7. "Is the AI making up fixes?"**
No model is involved in the patch. `rtarch repair` uses a **constrained library**:
each finding maps to exactly one known refactoring, emitted as a deterministic
unified diff, and checked with `git apply --check`. Refactorings that cannot be
expressed safely are marked `NOT_AUTOMATED` rather than guessed. The optional AI
*explainer* is separate and validator-gated (invented numbers and unknown QNX
APIs are rejected; `rtarch/validator.py`).

**Q8. "Does it work outside your machine?"**
`git clone && pip install -e . && rtarch analyze ...` works from any directory;
reports are byte-identical across two clone paths (proven). The CI gate
(`--fail-on critical`, `--json`) runs in GitHub Actions, and SARIF output feeds
code scanning. What does **not** work without an image is the real-QNX backend:
`scripts/smoke_test_qnx.sh qnx` reports `NOT RUN` (exit 2), never a fake pass.

**Q9. "Why should I trust the metrics?"**
Three independent checks: the percentile is cross-checked against a hand-computed
nearest-rank reference; the labeled suite scores the rules against declared
ground truth (precision/recall 1.00 on the current ten scenarios); and every
committed report regenerates byte-for-byte from its log. `verify/run_verify.py`
runs all of it.

**Q10. "What is the license situation with the QNX binaries?"**
No QNX proprietary binaries are in the repo. Compiled objects were stripped from
history (`git filter-repo`, verified: zero ELF blobs in history), the tree is
MIT, and the build uses the judge's own licensed SDP via `qcc`.
