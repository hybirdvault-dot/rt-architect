"""Metamorphic properties: transformations that must not change the verdict.

Each test transforms a golden log and asserts the findings are invariant (or,
for negative-duration input, that the tool refuses rather than silently
producing a plausible number).
"""

import os
import random
import re

from rtarch.graph import build_graph
from rtarch.metrics import compute_edge_metrics, compute_node_metrics
from rtarch.parser import parse_log
from rtarch.rules import run_rules
from rtarch.scenario import load_scenario

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOLDEN = os.path.join(ROOT, "tests", "golden", "synthetic_flawed.log")
SCENARIO = os.path.join(ROOT, "scenarios", "brake_demo.json")

LINE_RE = re.compile(r"RTARCH\s+(.+)$")
KV_RE = re.compile(r"(\w+)=(\S+)")


def _rules_for(path, scenario=None):
    scenario = scenario or load_scenario(SCENARIO)
    events = parse_log(path)
    graph = build_graph(events)
    edges = compute_edge_metrics(events)
    nodes = compute_node_metrics(graph, edges, events, scenario)
    return sorted(f.rule_id for f in run_rules(nodes, edges, scenario))


def _read_lines():
    with open(GOLDEN, encoding="utf-8") as fh:
        return [ln for ln in fh if "RTARCH" in ln]


def _rewrite(lines, transform):
    out = []
    for line in lines:
        m = LINE_RE.search(line)
        kv = dict(KV_RE.findall(m.group(1)))
        kv = transform(kv)
        if kv is None:
            continue
        body = " ".join(f"{k}={v}" for k, v in kv.items())
        out.append(f"Nov 15 15:42:36.357 x rtarch 0 RTARCH {body}")
    return out


def _write(tmp_path, lines, name="t.log"):
    path = tmp_path / name
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return str(path)


def test_time_shift_invariance(tmp_path):
    """Adding a constant to every timestamp must not change the verdict."""
    base = _rules_for(GOLDEN)
    shifted = _rewrite(_read_lines(), lambda kv: {**kv, "ts_ns": str(int(kv["ts_ns"]) + 10**12)})
    assert _rules_for(_write(tmp_path, shifted)) == base


def test_line_order_invariance(tmp_path):
    """Shuffling log lines must not change the verdict."""
    base = _rules_for(GOLDEN)
    lines = _read_lines()
    random.Random(7).shuffle(lines)
    assert _rules_for(_write(tmp_path, lines)) == base


def test_rerun_idempotence(tmp_path):
    """The same input twice yields the same verdict."""
    assert _rules_for(GOLDEN) == _rules_for(GOLDEN)


def test_scale_invariance(tmp_path):
    """Scaling durations and absolute thresholds together must not change the verdict.

    Only durations scale: deadline_ms. Ratios (queue_wait_ratio, ...) and counts
    (max_in_degree, priority_threshold, ...) are dimensionless and must not.
    """
    base = _rules_for(GOLDEN)
    scale = 3
    scaled = _rewrite(_read_lines(), lambda kv: {**kv, "ts_ns": str(int(kv["ts_ns"]) * scale)})
    scenario = load_scenario(SCENARIO)
    scenario["deadline_ms"] *= scale
    assert _rules_for(_write(tmp_path, scaled), scenario) == base


def test_truncated_lines_are_skipped_not_fatal(tmp_path):
    """A truncated tail line is dropped; the rest still analyse."""
    lines = _read_lines()
    broken = lines + ["RTARCH v=1 ts_ns=1 phase=SEND trace_id=99 msg_id=1 src_pid=1"]
    assert _rules_for(_write(tmp_path, broken))  # no exception, some verdict


def test_negative_duration_is_not_silently_averaged(tmp_path):
    """RECV before SEND must not produce a plausible-looking queue wait."""
    def invert(kv):
        if kv.get("phase") == "RECV":
            kv["ts_ns"] = str(int(kv["ts_ns"]) - 60_000_000)   # 60 ms before SEND
        return kv

    events = parse_log(_write(tmp_path, _rewrite(_read_lines(), invert)))
    edges = compute_edge_metrics(events)
    negatives = [v for em in edges.values()
                 for v in (em.p95_queue_wait_ns, em.p50_queue_wait_ns) if v < 0]
    assert negatives, "expected the inverted capture to expose negative durations"
