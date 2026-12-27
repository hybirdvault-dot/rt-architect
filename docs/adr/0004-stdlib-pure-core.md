# ADR-0004: A stdlib-pure core with five earned exceptions

- **Status:** Accepted (2026-12-25)
- **Context:** RTArchitect v1.0.0
- **Related:** [ADR-0001](0001-networkx-for-the-service-graph.md), [docs/design-notes.md](../design-notes.md)

## Context

"Deterministic-first" has a second meaning here: the analysis must run
anywhere a CPython interpreter exists — a CI runner, an air-gapped lab
machine, a host that has never seen a compiler. Every dependency is a place
where that promise can break (wheels, ABIs, system libraries, supply-chain
surface audited by `pip-audit` on every push).

The original design called for stdlib-only. Reality earned five exceptions,
each argued below:

| Dependency | Why it was let in | What it replaces |
| --- | --- | --- |
| `pydantic>=2` | The wire format is a contract; models make malformed events a validation error instead of a silent mis-parse. Rust core, no system deps. | hand-rolled `dataclass` validators that drifted from the schema |
| `networkx>=3` | See [ADR-0001](0001-networkx-for-the-service-graph.md). | hand-rolled adjacency dicts |
| `typer>=0.9` + `rich>=13` | The CLI is the product surface; typed options and pretty tables are worth two pure-Python wheels. | argparse + manual formatting |
| `jinja2>=3` | Reports are templates; hand-built HTML strings were unmaintainable. | string concatenation |

Everything else that was ever proposed — numpy/pandas (startup cost,
in-memory frames that defeat bounded-memory parsing), matplotlib (static SVG
is 30 lines of template), pygraphviz (system Graphviz) — was rejected. The
`ai` extra (`openai`) is optional and never imported by the deterministic
path ([ADR-0005](0005-ai-optional-behind-validated-fallback.md)).

## Decision

The core pipeline imports exactly those five packages, pinned as a floor in
`pyproject.toml` and audited by `pip-audit` in CI. Adding a sixth dependency
requires an ADR that answers: what does it replace, what is its supply-chain
and platform story, and why is stdlib not enough?

## Consequences

- `pip install rtarchitect` works on any CPython 3.10+ host; the Docker
  image is `python:3.12-slim` with nothing apt-installed.
- Cold-start and memory behaviour are predictable — which the bench budget
  (`bench/budget.json`) relies on.
- The cost is occasional "we could do this in one numpy line" pain, paid in
  exchange for running everywhere and auditing quickly.
