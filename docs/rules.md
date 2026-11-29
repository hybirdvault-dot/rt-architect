# Rule Catalog

All rules are deterministic functions of the metrics and the scenario
thresholds. Every finding carries the observed values and the thresholds that
triggered it.

## CRITICAL-PATH-001 — critical path deadline violation

| | |
|---|---|
| **Severity** | critical |
| **Condition** | `p95_processing_ns > deadline_ns` for a service on the critical path |
| **Observed** | p95 processing time, deadline |
| **Thresholds** | `deadline_ms` |
| **Recommendation** | Reduce the latency of the worst edge on the critical path |

## BOTTLENECK-001 — architectural bottleneck

| | |
|---|---|
| **Severity** | critical |
| **Condition** | `in_degree > max_in_degree` **and** `p95_processing_ns > deadline_ns * processing_deadline_fraction` |
| **Observed** | in-degree, p95 processing time, deadline |
| **Thresholds** | `max_in_degree`, `processing_deadline_fraction` |
| **Recommendation** | Split the service into fast-path and slow-path handlers |

## HEAD-OF-LINE-001 — head-of-line blocking

| | |
|---|---|
| **Severity** | warning |
| **Condition** | `high_priority_blocked_count > 0` **and** `low_priority_work_ratio > low_priority_work_ratio_threshold` |
| **Observed** | blocked high-priority count, low-priority work ratio |
| **Thresholds** | `low_priority_work_ratio` |
| **Recommendation** | Use a priority-based message queue or separate channels |

A high-priority block is a request with `prio >= priority_threshold` whose queue
wait exceeded `deadline_ns * blocked_queue_wait_ratio`.

## QUEUE-WAIT-001 — queue wait dominance

| | |
|---|---|
| **Severity** | warning |
| **Condition** | `p95_queue_wait_ns / p95_total_ns > queue_wait_ratio` |
| **Observed** | p95 queue wait, p95 total latency, ratio |
| **Thresholds** | `queue_wait_ratio` |
| **Recommendation** | Reduce server load or increase the server thread pool |

## SPOF-001 — single point of failure

| | |
|---|---|
| **Severity** | warning |
| **Condition** | `on_critical_path` **and** `in_degree > spof_min_in_degree` |
| **Observed** | in-degree, critical-path membership |
| **Thresholds** | `spof_min_in_degree` |
| **Recommendation** | Add redundancy or failover for this service |

## Ordering and deduplication

Findings are sorted by:

1. severity — critical, then warning, then info
2. node name — alphabetical
3. rule ID — alphabetical

They are deduplicated by `(rule_id, node, title)` and numbered sequentially in final
display order (`F-001`, `F-002`, ...).

## Threshold sensitivity

Thresholds are perturbed ±20% one at a time on the committed QNX capture
(`scripts/threshold_sensitivity.py examples/logs/real_qnx_flawed_slog2.txt
scenarios/brake_demo.json`). Of the seven thresholds, five leave the verdict
unchanged; two move it:

| Threshold | −20% | +20% | Effect at +20% |
|---|---|---|---|
| `queue_wait_ratio` | 8 | 6 | the two marginal edges (telemetry 0.52, diagnostics 0.57) stop firing; the perception edge (0.78) still does |
| `low_priority_work_ratio` | 8 | 7 | `HEAD-OF-LINE-001` no longer fires |

So `BOTTLENECK-001`, both `CRITICAL-PATH-001`, `SPOF-001` and the perception
`QUEUE-WAIT-001` are robust to a 20% threshold nudge; `HEAD-OF-LINE-001` and the
marginal `QUEUE-WAIT-001` findings are threshold-sensitive and should be read as
such. The script prints this table and exits 0; it is deterministic.

## Threshold rationale

Honest framing: these thresholds are a mix of principled derivations and
values chosen so the three demos separate cleanly. The sensitivity table above
is the evidence, not the justification — read both together.

- **`processing_deadline_fraction = 0.5` (CRITICAL-PATH-001, BOTTLENECK-001).**
  A service on the critical path that spends more than half the deadline
  working has no headroom for any queue wait at all; that is the point where a
  deadline miss becomes likely rather than possible. Below 0.5 a slow service
  can still absorb jitter.
- **`queue_wait_ratio = 0.5` (QUEUE-WAIT-001).** "Queue wait dominates" is a
  statement about where the time goes, so the natural threshold is half the
  end-to-end latency. A ratio above 0.5 means the sender waits longer than the
  receiver works — the signature of starvation rather than load.
- **`low_priority_work_ratio = 0.4` (HEAD-OF-LINE-001).** Firing requires high
  priority requests to be blocked *and* low-priority work to be a large share of
  what the service handles. 0.4 means two-fifths or more of the work is
  low-priority; below that, occasional blocking is normal dispatching.
- **`blocked_queue_wait_ratio = 0.2` (HEAD-OF-LINE-001).** A high-priority
  request counts as "blocked" once its queue wait exceeds 20% of the deadline —
  a miss is possible but not yet likely. This is deliberately lower than the
  0.5 processing fraction: queue wait is the leading indicator, processing is
  the failure.
- **`max_in_degree = 2` (BOTTLENECK-001), `spof_min_in_degree = 2` (SPOF-001).**
  Three or more independent producers feeding one service means the service's
  latency is now a function of all of them, and there is no alternative path
  when it stalls. Both are structural, so they are counts, not durations.
- **`priority_threshold = 20`.** Splits "real-time" producers (≥20) from
  best-effort ones in the demo. It is the boundary the RTARCH schema exposes;
  changing it changes which requests count as high-priority.
