# ADR-0005: AI is optional, bounded at 5 seconds, and validated on output

- **Status:** Accepted (2026-12-25)
- **Context:** RTArchitect v1.0.0
- **Related:** [docs/trust_model.md](../trust_model.md), [CONTRIBUTING.md](../../CONTRIBUTING.md)

## Context

An LLM can write plausible prose about a finding — and plausible prose about
numbers that do not exist. For an *evidence* tool that is poison: one
hallucinated p95 or invented QNX API in an explanation and no auditor ever
trusts a report again. The safe designs were:

1. no AI at all;
2. AI as a strictly-optional **explainer** whose output never touches the
   verdict, is bounded in time, and is machine-validated before display.

## Decision

Option 2, with the rule stated once in CONTRIBUTING.md and enforced by
tests: **if AI is not working, ship without AI. Never ship without the rule
engine.**

- `--ai` is opt-in; the deterministic pipeline runs to completion first,
  findings and exit status already decided.
- The call has a **hard 5-second bound**; on timeout, network error, or any
  malformed response, the deterministic template fallback is used and the
  output is badged `[Fallback]` so readers know prose origin.
- Every AI explanation passes `rtarch/validator.py` before display: finding
  IDs must exist, numbers must match the finding's evidence
  (token-boundary matching — "12.6" must not match "112.6"), and QNX API
  names must come from an explicit allowlist. Rejected prose falls back to
  the template.
- The AI layer is a package extra (`rtarchitect[ai]`); the core never
  imports it, so it can never be a dependency of the verdict.

## Consequences

- The verdict is reproducible on an air-gapped machine with zero network —
  the claim the verify harness checks (AI-off paths).
- AI improves *communication* of findings, never their content. Marketing
  can say "AI-assisted explanations, deterministic verdicts" without an
  asterisk.
- Validator maintenance is a real cost: every new API in explanations needs
  an allowlist entry, and every number the AI may cite must be matched
  against evidence. That cost is the price of trust, and tests pin it
  (`tests/test_ai_validator.py`).
