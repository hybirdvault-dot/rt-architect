#!/usr/bin/env python3
"""Regenerate docs/demo/report.json from the committed captures.

Deterministic: same logs + same code => same bytes. The dashboard is only as
honest as this file, so it is produced by the tool itself.
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from rtarch.graph import build_graph
from rtarch.metrics import compute_edge_metrics, compute_node_metrics
from rtarch.parser import parse_log
from rtarch.report import file_provenance
from rtarch.rules import run_rules
from rtarch.uncertainty import edge_p95_queue_ci

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def side(log, scenario, label):
    events = parse_log(os.path.join(ROOT, log))
    graph = build_graph(events)
    edges = compute_edge_metrics(events)
    nodes = compute_node_metrics(graph, edges, events, scenario)
    findings = run_rules(nodes, edges, scenario)
    ci = edge_p95_queue_ci(events)
    return {
        "label": label,
        "log": log,
        "provenance": file_provenance(os.path.join(ROOT, log)),
        "events": len(events),
        "counts": {
            "critical": sum(1 for f in findings if f.severity == "critical"),
            "warning": sum(1 for f in findings if f.severity == "warning"),
            "info": sum(1 for f in findings if f.severity == "info"),
        },
        "findings": [
            {"id": f.finding_id, "rule_id": f.rule_id, "severity": f.severity,
             "node": f.node, "title": f.title, "condition": f.condition,
             "observed": f.observed, "thresholds": f.thresholds, "evidence": f.evidence}
            for f in findings
        ],
        "edges": [
            {"edge": k, "src": v.src_name, "dst": v.dst_name, "msg_type": v.msg_type,
             "n": v.count, "p95_queue_ms": round(v.p95_queue_wait_ns / 1e6, 3),
             "ci_ms": [round(ci[k][0] / 1e6, 2), round(ci[k][1] / 1e6, 2)] if k in ci else None,
             "p95_processing_ms": round(v.p95_processing_ns / 1e6, 3),
             "p95_total_ms": round(v.p95_total_ns / 1e6, 3)}
            for k, v in sorted(edges.items())
        ],
        "nodes": [
            {"name": k, "in_degree": v.in_degree, "out_degree": v.out_degree,
             "p95_processing_ms": round(v.p95_processing_ns / 1e6, 3),
             "messages": v.total_messages_received, "critical": v.on_critical_path,
             "high_blocked": v.high_priority_blocked_count,
             "low_ratio": v.low_priority_work_ratio}
            for k, v in sorted(nodes.items())
        ],
    }


def main() -> int:
    with open(os.path.join(ROOT, "scenarios", "brake_demo.json"), encoding="utf-8") as _fh:
        scenario = json.load(_fh)
    payload = {
        "scenario": "brake_demo",
        "deadline_ms": scenario["deadline_ms"],
        "thresholds": scenario["thresholds"],
        "flawed": side("examples/logs/real_qnx_flawed_slog2.txt", scenario, "flawed"),
        "fixed": side("examples/logs/real_qnx_fixed_slog2.txt", scenario, "fixed"),
    }
    out = os.path.join(ROOT, "docs", "demo", "report.json")
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, indent=2, sort_keys=True)
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
