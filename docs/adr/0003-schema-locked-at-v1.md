# ADR-0003: The event schema is locked at v1 (and how v2 happens)

- **Status:** Accepted (2026-12-25)
- **Context:** RTArchitect v1.0.0
- **Related:** [docs/event_schema.md](../event_schema.md), [docs/trust_model.md](../trust_model.md)

## Context

The RTARCH wire format — the `key=value` fields on each `RTARCH` slog2 line,
emitted by `target/qnx8_demo/include/rtarch_ipc.h` — is consumed by three
independent implementations: the Python parser, the TypeScript engine in
`console/lib/engine.ts`, and the verify harness. A silent format change
invalidates every committed capture, every golden fixture and the byte-
determinism of every past report.

Schema v1.1 added the optional `seq` field **additively** (ring-buffer loss
detection): v1.0 parsers ignore it, v1.1 parsers use it. That is the only
kind of change allowed without a major bump.

## Decision

The schema is locked at v1 (v1.0 + the additive v1.1 `seq`). The parser
validates `v=` and rejects unknown major versions with a typed
"unsupported schema version" error rather than mis-parsing. Any v2:

1. starts as a proposal in `docs/event_schema.md` with the field list,
   its rationale, and what each existing consumer must do;
2. gets its own ADR superseding this one;
3. lands with a migration fixture (a v1 log and its v2 twin) so old captures
   still parse under the supported-version window;
4. bumps the **tool's major version** (semver contract, README) — parsers
   that accept v2 and reject v1 break downstream golden fixtures, and the
   version says so.

## Consequences

- Every committed capture stays analyzable forever; provenance SHA-256s in
  old reports keep verifying.
- Instrumentation authors (`rtarch_ipc.h` consumers) can rely on the format
  the way they rely on the ABI: additive only within v1.
- The cost is bureaucracy for format evolution — paid deliberately, because
  the alternative is an evidence tool whose old evidence stops meaning
  anything.
