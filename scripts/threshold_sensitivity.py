#!/usr/bin/env python3
"""Threshold sensitivity: does the verdict survive a +/-20% threshold change?

For each threshold in the scenario, perturb it by -20% / base / +20% (one at a
time), re-run the rule engine and report how many findings change. A verdict
that flips on a 20% nudge is fragile; one that holds is defensible.

Usage:
    python scripts/threshold_sensitivity.py <log> <scenario> [--delta 0.2]
"""

import argparse
import copy
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from rtarch.graph import build_graph  # noqa: E402
from rtarch.metrics import compute_edge_metrics, compute_node_metrics  # noqa: E402
from rtarch.parser import parse_log  # noqa: E402
from rtarch.rules import run_rules  # noqa: E402
from rtarch.scenario import load_scenario  # noqa: E402


def verdicts(events, scenario):
    graph = build_graph(events)
    edges = compute_edge_metrics(events)
    nodes = compute_node_metrics(graph, edges, events, scenario)
    findings = run_rules(nodes, edges, scenario)
    return sorted(f.rule_id for f in findings), len(findings)

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("log")
    ap.add_argument("scenario")
    ap.add_argument("--delta", type=float, default=0.2)
    args = ap.parse_args()

    events = parse_log(args.log)
    base_scenario = load_scenario(args.scenario)
    thresholds = base_scenario.get("thresholds", {})

    base_rules, base_count = verdicts(events, base_scenario)
    print(f"log={args.log}  scenario={args.scenario}")
    print(f"base: {base_count} findings {base_rules}")
    print(f"perturbation: +/-{args.delta:.0%} per threshold, one at a time\n")
    print(f"{'threshold':<32} {'base':>8} {'-20%':>8} {'+20%':>8}  verdict")
    print("-" * 72)

    fragile = 0
    for key, value in sorted(thresholds.items()):
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            continue
        row = []
        for factor in (1 - args.delta, 1.0, 1 + args.delta):
            scenario = copy.deepcopy(base_scenario)
            scenario["thresholds"][key] = value * factor
            rules, count = verdicts(events, scenario)
            row.append((count, rules))
        stable = row[0][0] == row[2][0] == base_count
        if not stable:
            fragile += 1
        changed = ""
        if not stable:
            gained = sorted(set(row[2][1]) - set(base_rules))
            lost = sorted(set(base_rules) - set(row[2][1]))
            changed = ("lost " + ",".join(x.split("-")[0] for x in lost)
                       + " gained " + ",".join(x.split("-")[0] for x in gained)).strip()
        print(f"{key:<32} {value:>8} {row[0][0]:>8} {row[2][0]:>8}  "
              f"{'stable' if stable else 'CHANGES: ' + changed}")

    print("-" * 72)
    print(f"{fragile} of {len(thresholds)} thresholds change the verdict at +/-20%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
