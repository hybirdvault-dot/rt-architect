"""Uncertainty for reported latency percentiles.

A p95 computed from 50 samples is a point estimate, not a fact. This module adds
a deterministic bootstrap confidence interval so the report can say, for example,
"12.6 ms [95% CI 10.2–14.9], n=50".

Determinism: the resample RNG is seeded, so the same input always yields the
same interval and reports stay byte-identical. No wall clock, no global RNG.
"""

import random

from .metrics import edge_sample_vectors, percentile

DEFAULT_RESAMPLES = 2000
DEFAULT_SEED = 0


def bootstrap_ci(
    samples: list[int],
    p: float,
    resamples: int = DEFAULT_RESAMPLES,
    seed: int = DEFAULT_SEED,
    alpha: float = 0.05,
) -> tuple[int, int]:
    """95% bootstrap CI (percentile method) for a percentile of `samples`."""
    if not samples:
        return (0, 0)

    rng = random.Random(seed)
    n = len(samples)
    stats = []
    for _ in range(resamples):
        draw = [samples[rng.randrange(n)] for _ in range(n)]
        stats.append(percentile(draw, p))
    stats.sort()
    lo = stats[int((alpha / 2) * resamples)]
    hi = stats[min(int((1 - alpha / 2) * resamples), resamples - 1)]
    return (lo, hi)


def format_ms(value_ns: int) -> str:
    return f"{value_ns / 1e6:.2f}"


def format_ms_ci(lo_ns: int, hi_ns: int) -> str:
    return f"[{lo_ns / 1e6:.2f}, {hi_ns / 1e6:.2f}]"


def edge_p95_queue_ci(events) -> dict:
    """Bootstrap 95% CI for each edge's p95 queue wait (nanoseconds)."""
    return {
        key: bootstrap_ci(vectors["queue"], 95)
        for key, vectors in edge_sample_vectors(events).items()
    }
