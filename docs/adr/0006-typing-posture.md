# ADR-0006: Typing posture — the freeze is lifted, mypy stays blocking

- **Status:** Accepted (2026-12-25)
- **Owner:** @hybirdvault-dot
- **Review:** at v1.1.0 planning
- **Related:** [ADR-0004](0004-stdlib-pure-core.md), CI (`ci.yml`)

## Context

During the P0 fix pass (commit `512ddf6`, 2026-11-22), eight
modules were rewritten under time pressure and excluded from the typing-
modernisation rules. A comment in `pyproject.toml` recorded the debt as
"eight modules … excluded … their logic is frozen" — with no owner, no
review date, and, as it turned out, no actual exclusion configured.

That comment became false over time: `mypy rtarch/ --ignore-missing-imports`
passes cleanly on all 16 modules today. A stale exemption is worse than no
exemption, because it tells readers a rule is suspended when it is not.

## Decision

1. The stale comment is deleted. There is **no typing exclusion**: all 16
   modules type-check, and `mypy` runs as a **blocking** CI check on every
   push and PR.
2. New modules must land typed. `Any` is allowed where a boundary genuinely
   cannot know (JSON payloads); untyped defs are not.
3. `--ignore-missing-imports` remains (third-party stubs are out of scope);
   everything else is strict-by-convention.
4. This ADR is reviewed at v1.1.0 planning: if typing friction is slowing
   changes, the remedy is *better types*, not re-freezing modules.

## Consequences

- The one piece of documented technical debt is either gone or real — never
  a comment that describes a past state.
- Refactors (like the streaming parser) are safe to attempt precisely
  because the type checker guards the invariants.
- Cost: occasional mypy-driven churn on trivial functions. Accepted.
