# ADR-0001: NetworkX for the service graph

- **Status:** Accepted (2026-12-25)
- **Context:** RTArchitect v1.0.0
- **Related:** [docs/architecture.md](../architecture.md), [docs/design-notes.md](../design-notes.md)

## Context

The pipeline needs a directed service graph: nodes are services, edges are
observed message flows, and the rules need in/out degree, edge attributes and
simple traversal. Candidate options:

1. **NetworkX** — pure Python, no system libraries, `pip install` anywhere.
2. **igraph** — C core with Python bindings; faster, but wheels are
   platform-specific and the build breaks on unusual hosts.
3. **Graphviz-native** (pygraphviz) — needs the Graphviz C headers and
   binaries installed on the host; layout-first, query-poor.

The tool's users run analysis on whatever machine has the log: a Linux CI
runner, a macOS laptop, potentially a QNX host with no compiler toolchain
beyond `qcc`. Anything that smells like a system dependency multiplies the
install support matrix for no benefit at our scale.

Our graphs are tiny: the real QNX capture builds **5 nodes and 4 edges**.
Even a pathological microservice capture (say 100 services) is trivial for
NetworkX. There is no performance regime in this problem domain where igraph
wins by an amount anyone would notice.

## Decision

Use NetworkX (`networkx>=3`) as the only graph library. Layout is not its
job: the HTML report renders a hand-rolled static SVG via the Jinja template
([rtarch/report.py](../../rtarch/report.py)), so no Graphviz binary is ever
required.

## Consequences

- Install is `pip install rtarchitect` on any CPython 3.10+ host; no
  compiler, no system packages.
- Edge attributes (message types, percentiles) are plain dicts — easy to
  assert on in tests and to serialise into reports.
- The known limit: static SVG layout stays readable up to roughly 40
  services. Beyond that the report degrades (still correct, less pretty);
  that bound is documented in the README's known-limits table and tracked as
  an issue rather than silently ignored.
- If a future rule needs heavy graph algorithms (centrality, cycles at
  scale), revisit igraph **then**, with a benchmark — not before.
