#!/usr/bin/env python3
"""Labeled scenario suite: ground truth vs RTArchitect's verdicts.

Each scenario is generated with known injected structure, and the expected rule
set is declared up front. We then run the real pipeline (parser -> graph ->
metrics -> rules) and score per-rule precision/recall, including negatives
(scenarios where a rule must NOT fire).

Run:  python bench/labeled_suite.py
"""

import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from rtarch.graph import build_graph
from rtarch.metrics import compute_edge_metrics, compute_node_metrics
from rtarch.parser import parse_log
from rtarch.rules import run_rules

RULES = ["BOTTLENECK-001", "CRITICAL-PATH-001", "HEAD-OF-LINE-001",
         "QUEUE-WAIT-001", "SPOF-001"]

BASE_THRESHOLD = {
    "max_in_degree": 2,
    "processing_deadline_fraction": 0.5,
    "low_priority_work_ratio": 0.4,
    "queue_wait_ratio": 0.5,
    "spof_min_in_degree": 2,
    "priority_threshold": 20,
    "blocked_queue_wait_ratio": 0.2,
}


def emit(path, services, flows, start_ns=1_000_000_000):
    """Write an RTARCH log. flows: (src, dst, n, period_ns, queue_ns, proc_ns, msg_type, prio)."""
    pid = {name: 1000 + i for i, name in enumerate(services)}
    trace = 1000
    lines = []
    for src, dst, n, period, queue, proc, mtype, prio in flows:
        for i in range(n):
            trace += 1
            t = start_ns + i * period
            for phase, ts, sp, dp in (
                ("SEND", t, src, dst),
                ("RECV", t + queue, src, dst),
                ("REPLY", t + queue + proc, dst, src),
            ):
                lines.append(
                    f"RTARCH v=1 ts_ns={ts} phase={phase} trace_id={trace} msg_id={i} "
                    f"src_pid={pid[sp]} src_name={sp} dst_pid={pid[dp]} dst_name={dp} "
                    f"msg_type={mtype} prio={prio}"
                )
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


def scenario(name, services, critical_path, flows, expect, deadline_ms=5.0):
    return {
        "name": name,
        "services": services,
        "critical_path": critical_path,
        "flows": flows,
        "expect": set(expect),
        "deadline_ms": deadline_ms,
    }


def build_scenarios():
    S = []
    # 1. classic priority inversion: one slow server, brake commands queued behind
    #    low-priority work. High-priority requests ARE the blocked ones.
    S.append(scenario(
        "hol_bottleneck", ["sensor", "brake", "telemetry", "diagnostics"],
        ["sensor", "brake"],
        [("sensor", "brake", 100, 5_000_000, 6_000_000, 8_000_000, "SENSOR_FRAME", 25),
         ("telemetry", "brake", 100, 5_000_000, 9_000_000, 8_000_000, "TELEMETRY_REQ", 10),
         ("diagnostics", "brake", 50, 10_000_000, 8_000_000, 8_000_000, "DIAG_REQ", 10)],
        {"BOTTLENECK-001", "CRITICAL-PATH-001", "HEAD-OF-LINE-001",
         "QUEUE-WAIT-001", "SPOF-001"}))

    # 2. negative: healthy, nothing should fire
    S.append(scenario(
        "healthy", ["sensor", "brake"],
        ["sensor", "brake"],
        [("sensor", "brake", 100, 5_000_000, 50_000, 200_000, "SENSOR_FRAME", 25)],
        set()))

    # 3. negative: high load but meets deadline
    S.append(scenario(
        "busy_but_meets_deadline", ["sensor", "brake"],
        ["sensor", "brake"],
        [("sensor", "brake", 200, 1_000_000, 300_000, 400_000, "SENSOR_FRAME", 25)],
        set()))

    # 4. negative for SPOF: true redundancy (second brake process)
    S.append(scenario(
        "redundant_brake", ["sensor", "brake_a", "brake_b"],
        ["sensor", "brake_a"],
        [("sensor", "brake_a", 100, 5_000_000, 100_000, 500_000, "SENSOR_FRAME", 25),
         ("sensor", "brake_b", 100, 5_000_000, 100_000, 500_000, "SENSOR_FRAME", 25)],
        set()))

    # 5. queue starvation on one edge only (probe uses an allowed type)
    S.append(scenario(
        "queue_starved_edge", ["sensor", "worker", "probe"],
        ["sensor", "worker"],
        [("sensor", "worker", 100, 5_000_000, 100_000, 1_000_000, "SENSOR_FRAME", 25),
         ("probe", "worker", 100, 5_000_000, 9_000_000, 1_000_000, "TELEMETRY_REQ", 10)],
        {"QUEUE-WAIT-001"}))

    # 6. deadline violation without a bottleneck (single producer, slow handler)
    S.append(scenario(
        "slow_critical_handler", ["sensor", "brake"],
        ["sensor", "brake"],
        [("sensor", "brake", 100, 5_000_000, 100_000, 6_000_000, "SENSOR_FRAME", 25)],
        {"CRITICAL-PATH-001"}))

    # 7. head-of-line without queue-wait dominance
    S.append(scenario(
        "hol_only", ["sensor", "brake", "telemetry"],
        ["sensor", "brake"],
        [("sensor", "brake", 100, 5_000_000, 2_000_000, 5_000_000, "SENSOR_FRAME", 25),
         ("telemetry", "brake", 200, 5_000_000, 1_000_000, 5_000_000, "TELEMETRY_REQ", 10)],
        {"HEAD-OF-LINE-001"}))

    # 8. fan-in bottleneck (three producers, one slow shared server)
    S.append(scenario(
        "fan_in_bottleneck", ["a", "b", "c", "brake"],
        ["a", "brake"],
        [(p, "brake", 60, 5_000_000, 200_000, 3_000_000, "TELEMETRY_REQ", 25)
         for p in ("a", "b", "c")],
        {"BOTTLENECK-001", "SPOF-001"}))

    # 9. negative for BOTTLENECK: fan-in but fast handler (only SPOF can fire)
    S.append(scenario(
        "fan_in_fast", ["a", "b", "c", "brake"],
        ["a", "brake"],
        [(p, "brake", 60, 5_000_000, 200_000, 1_000_000, "TELEMETRY_REQ", 25)
         for p in ("a", "b", "c")],
        {"SPOF-001"}))

    # 10. negative: SPOF cleared AND everything else clean
    S.append(scenario(
        "fully_redundant_clean", ["sensor", "brake_a", "brake_b"],
        ["sensor", "brake_a"],
        [("sensor", "brake_a", 100, 5_000_000, 50_000, 300_000, "SENSOR_FRAME", 25),
         ("sensor", "brake_b", 100, 5_000_000, 50_000, 300_000, "SENSOR_FRAME", 25)],
        set()))
    return S


def evaluate(sc, td):
    log = os.path.join(td, f"{sc['name']}.log")
    emit(log, sc["services"], sc["flows"])
    scenario = {
        "scenario": sc["name"],
        "deadline_ms": sc["deadline_ms"],
        "critical_path": sc["critical_path"],
        "thresholds": dict(BASE_THRESHOLD),
    }
    events = parse_log(log)
    graph = build_graph(events)
    edges = compute_edge_metrics(events)
    nodes = compute_node_metrics(graph, edges, events, scenario)
    findings = run_rules(nodes, edges, scenario)
    got = {f.rule_id for f in findings}
    return got


def main() -> int:
    tp = {r: 0 for r in RULES}
    fp = {r: 0 for r in RULES}
    fn = {r: 0 for r in RULES}
    print(f"{'scenario':<26} {'expected':<40} {'got':<40} verdict")
    print("-" * 110)
    with tempfile.TemporaryDirectory() as td:
        for sc in build_scenarios():
            got = evaluate(sc, td)
            exp = sc["expect"]
            ok = got == exp
            print(f"{sc['name']:<26} {','.join(sorted(exp)) or '-':<40} "
                  f"{','.join(sorted(got)) or '-':<40} {'OK' if ok else 'MISMATCH'}")
            for r in RULES:
                if r in exp and r in got:
                    tp[r] += 1
                elif r in got and r not in exp:
                    fp[r] += 1
                elif r in exp and r not in got:
                    fn[r] += 1

    print("-" * 110)
    print(f"{'rule':<22} {'TP':>3} {'FP':>3} {'FN':>3} {'precision':>10} {'recall':>8}")
    for r in RULES:
        prec = tp[r] / (tp[r] + fp[r]) if tp[r] + fp[r] else 1.0
        rec = tp[r] / (tp[r] + fn[r]) if tp[r] + fn[r] else 1.0
        print(f"{r:<22} {tp[r]:>3} {fp[r]:>3} {fn[r]:>3} {prec:>10.2f} {rec:>8.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
