# ADR-0002: Exactly five rules, and what justifies a sixth

- **Status:** Accepted (2026-12-25)
- **Context:** RTArchitect v1.0.0
- **Related:** [docs/rules.md](../rules.md), [bench/labeled_suite.py](../../bench/labeled_suite.py)

## Context

The rule engine ships exactly five rules: `BOTTLENECK-001`,
`CRITICAL-PATH-001`, `HEAD-OF-LINE-001`, `QUEUE-WAIT-001`, `SPOF-001`.
The obvious question is "why five?" — and the honest answer is that these
are the five architectural failure modes we can detect **deterministically
from IPC trace data alone**, each with:

- a real QNX mechanism behind it (FIFO servers, synchronous `MsgSend`,
  fan-in hubs, single-instance services),
- a scenario-configurable threshold with documented rationale
  ([docs/rules.md](../rules.md) records a ±20% sensitivity analysis),
- a labelled positive *and* negative in `bench/labeled_suite.py`
  (measured precision/recall 1.00/1.00 per rule),
- and a golden fixture where it fires plus one where it clears.

That is the bar. A sixth rule that fires on "suspicious patterns" without a
separating threshold is how a diagnostic tool becomes a noise machine.

## Decision

Five rules. A sixth must arrive with, in the same PR:

1. the failure **mechanism** it detects, named in QNX terms;
2. a **threshold** that separates healthy from flawed on two committed
   fixtures (one where it fires, one where it must stay silent);
3. a row in `bench/labeled_suite.py` with the measured precision/recall;
4. a metamorphic property test proving it is a deterministic function of
   metrics + scenario (no clock, no RNG, no AI);
5. a threshold-sensitivity entry in `docs/rules.md`;
6. an issue triaged through the `rule-proposal` template first.

Rule proposals that cannot produce the separating threshold are closed as
premature — see the `rule-proposal` issue template.

## Consequences

- The tool's verdict stays explainable: five rules, five stories, each with
  evidence. Judges and auditors can hold all of it in their heads.
- "Only five rules" is a marketing weakness and a correctness strength; the
  README states the count openly instead of hiding it.
- Metamorphic and adversarial tests grow linearly with rules, keeping the
  suite fast enough for per-PR CI.
