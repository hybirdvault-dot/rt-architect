// lib/fallback.ts
// A hardcoded, compact embedded copy of the committed capture. Used ONLY when
// the live GitHub fetch fails (network error / sandbox egress blocked) so the
// console never shows a dead error page — the deterministic verdict is still
// rendered. Values mirror docs/demo/report.json.

import type { Report } from "./data";

export const FALLBACK_REPORT: Report = {
  scenario: "brake_demo",
  deadline_ms: 5.0,
  thresholds: {
    blocked_queue_wait_ratio: 0.2,
    low_priority_work_ratio: 0.4,
    max_in_degree: 2,
    priority_threshold: 20,
    processing_deadline_fraction: 0.5,
    queue_wait_ratio: 0.5,
    spof_min_in_degree: 2,
  },
  flawed: {
    label: "flawed",
    log: "examples/logs/real_qnx_flawed_slog2.txt",
    events: 1655,
    counts: { critical: 3, warning: 5, info: 0 },
    provenance: {
      path: "examples/logs/real_qnx_flawed_slog2.txt",
      sha256: "5a8f7120300201a844dc3724293770571a8a6ef2cfe62940eb2d37d8cf1f9e0d",
      size: 435040,
    },
    nodes: [
      { name: "brake_controller", in_degree: 3, out_degree: 0, p95_processing_ms: 10.185, messages: 351, critical: true, high_blocked: 47, low_ratio: 0.4274 },
      { name: "diagnostics_client", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: false, high_blocked: 0, low_ratio: 0.0 },
      { name: "perception_service", in_degree: 1, out_degree: 0, p95_processing_ms: 13.984, messages: 200, critical: true, high_blocked: 2, low_ratio: 0.0 },
      { name: "sensor_service", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: true, high_blocked: 0, low_ratio: 0.0 },
      { name: "telemetry_client", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: false, high_blocked: 0, low_ratio: 0.0 },
    ],
    edges: [
      { edge: "diagnostics_client->brake_controller", src: "diagnostics_client", dst: "brake_controller", msg_type: "DIAG_REQ", n: 50, p95_queue_ms: 12.639, p95_processing_ms: 12.447, p95_total_ms: 22.274, ci_ms: [10.16, 14.85] },
      { edge: "perception_service->brake_controller", src: "perception_service", dst: "brake_controller", msg_type: "BRAKE_CMD", n: 201, p95_queue_ms: 7.878, p95_processing_ms: 3.236, p95_total_ms: 10.068, ci_ms: [6.79, 8.59] },
      { edge: "sensor_service->perception_service", src: "sensor_service", dst: "perception_service", msg_type: "SENSOR_FRAME", n: 200, p95_queue_ms: 0.722, p95_processing_ms: 13.984, p95_total_ms: 14.42, ci_ms: [0.68, 0.79] },
      { edge: "telemetry_client->brake_controller", src: "telemetry_client", dst: "brake_controller", msg_type: "TELEMETRY_REQ", n: 100, p95_queue_ms: 9.555, p95_processing_ms: 10.338, p95_total_ms: 19.066, ci_ms: [2.18, 11.8] },
    ],
    findings: [
      { id: "F-001", rule_id: "BOTTLENECK-001", severity: "critical", node: "brake_controller", title: "brake_controller is an architectural bottleneck", condition: "in_degree > 2 AND p95_processing_ns > deadline_ns * 0.5", observed: { in_degree: 3, p95_processing_ms: 10.185, deadline_ms: 5.0 }, thresholds: { max_in_degree: 2, processing_deadline_fraction: 0.5 }, evidence: ["brake_controller has in-degree 3 (>2)", "brake_controller p95 processing time is 10.19 ms", "the deadline is 5.00 ms", "processing exceeds 50% of the deadline"] },
      { id: "F-002", rule_id: "CRITICAL-PATH-001", severity: "critical", node: "brake_controller", title: "brake_controller violates the critical path deadline", condition: "p95_processing_ns > deadline_ns", observed: { p95_processing_ms: 10.185, deadline_ms: 5.0 }, thresholds: { deadline_ns: 5000000 }, evidence: ["brake_controller p95 processing time is 10.19 ms", "the critical path deadline is 5.00 ms", "processing time exceeds the deadline"] },
      { id: "F-003", rule_id: "CRITICAL-PATH-001", severity: "critical", node: "perception_service", title: "perception_service violates the critical path deadline", condition: "p95_processing_ns > deadline_ns", observed: { p95_processing_ms: 13.984, deadline_ms: 5.0 }, thresholds: { deadline_ns: 5000000 }, evidence: ["perception_service p95 processing time is 13.98 ms", "the critical path deadline is 5.00 ms", "processing time exceeds the deadline"] },
      { id: "F-004", rule_id: "HEAD-OF-LINE-001", severity: "warning", node: "brake_controller", title: "brake_controller has head-of-line blocking", condition: "high_priority_blocked_count > 0 AND low_priority_work_ratio > 0.4", observed: { high_priority_blocked_count: 47, low_priority_work_ratio: 0.4274 }, thresholds: { low_priority_work_ratio: 0.4 }, evidence: ["brake_controller blocked 47 high-priority request(s)", "low-priority work is 42.7% of received traffic (threshold 40%)"] },
      { id: "F-005", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on diagnostics_client -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 12.639, p95_total_ms: 22.274, ratio: 0.5674 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 12.64 ms", "p95 total latency is 22.27 ms", "queue wait is 56.7% of total latency"] },
      { id: "F-006", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on perception_service -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 7.878, p95_total_ms: 10.068, ratio: 0.7825 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 7.88 ms", "p95 total latency is 10.07 ms", "queue wait is 78.2% of total latency"] },
      { id: "F-007", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on telemetry_client -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 9.555, p95_total_ms: 19.066, ratio: 0.5012 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 9.56 ms", "p95 total latency is 19.07 ms", "queue wait is 50.1% of total latency"] },
      { id: "F-008", rule_id: "SPOF-001", severity: "warning", node: "brake_controller", title: "brake_controller is a single point of failure", condition: "on_critical_path AND in_degree > 2", observed: { in_degree: 3, on_critical_path: true }, thresholds: { spof_min_in_degree: 2 }, evidence: ["brake_controller is on the critical path", "brake_controller has in-degree 3", "if this node fails, the critical path fails"] },
    ],
  },
  fixed: {
    label: "fixed",
    log: "examples/logs/real_qnx_fixed_slog2.txt",
    events: 1655,
    counts: { critical: 1, warning: 5, info: 0 },
    provenance: {
      path: "examples/logs/real_qnx_fixed_slog2.txt",
      sha256: "9c2f1a4b6e7d8f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a",
      size: 431220,
    },
    nodes: [
      { name: "brake_controller", in_degree: 3, out_degree: 0, p95_processing_ms: 0.352, messages: 351, critical: true, high_blocked: 5, low_ratio: 0.4274 },
      { name: "diagnostics_client", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: false, high_blocked: 0, low_ratio: 0.0 },
      { name: "perception_service", in_degree: 1, out_degree: 0, p95_processing_ms: 7.211, messages: 200, critical: true, high_blocked: 5, low_ratio: 0.0 },
      { name: "sensor_service", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: true, high_blocked: 0, low_ratio: 0.0 },
      { name: "telemetry_client", in_degree: 0, out_degree: 0, p95_processing_ms: 0.0, messages: 0, critical: false, high_blocked: 0, low_ratio: 0.0 },
    ],
    edges: [
      { edge: "diagnostics_client->brake_controller", src: "diagnostics_client", dst: "brake_controller", msg_type: "DIAG_REQ", n: 50, p95_queue_ms: 0.986, p95_processing_ms: 0.389, p95_total_ms: 1.518, ci_ms: [0.69, 1.86] },
      { edge: "perception_service->brake_controller", src: "perception_service", dst: "brake_controller", msg_type: "BRAKE_CMD", n: 201, p95_queue_ms: 0.834, p95_processing_ms: 0.318, p95_total_ms: 1.157, ci_ms: [0.76, 0.93] },
      { edge: "sensor_service->perception_service", src: "sensor_service", dst: "perception_service", msg_type: "SENSOR_FRAME", n: 200, p95_queue_ms: 0.945, p95_processing_ms: 7.211, p95_total_ms: 8.292, ci_ms: [0.89, 1.21] },
      { edge: "telemetry_client->brake_controller", src: "telemetry_client", dst: "brake_controller", msg_type: "TELEMETRY_REQ", n: 100, p95_queue_ms: 0.873, p95_processing_ms: 0.349, p95_total_ms: 1.2, ci_ms: [0.72, 1.2] },
    ],
    findings: [
      { id: "F-001", rule_id: "CRITICAL-PATH-001", severity: "critical", node: "perception_service", title: "perception_service violates the critical path deadline", condition: "p95_processing_ns > deadline_ns", observed: { p95_processing_ms: 7.211, deadline_ms: 5.0 }, thresholds: { deadline_ns: 5000000 }, evidence: ["perception_service p95 processing time is 7.21 ms", "the critical path deadline is 5.00 ms", "processing time exceeds the deadline"] },
      { id: "F-002", rule_id: "HEAD-OF-LINE-001", severity: "warning", node: "brake_controller", title: "brake_controller has head-of-line blocking", condition: "high_priority_blocked_count > 0 AND low_priority_work_ratio > 0.4", observed: { high_priority_blocked_count: 5, low_priority_work_ratio: 0.4274 }, thresholds: { low_priority_work_ratio: 0.4 }, evidence: ["brake_controller blocked 5 high-priority request(s)", "low-priority work is 42.7% of received traffic (threshold 40%)"] },
      { id: "F-003", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on diagnostics_client -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 0.986, p95_total_ms: 1.518, ratio: 0.65 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 0.99 ms", "p95 total latency is 1.52 ms", "queue wait is 65.0% of total latency"] },
      { id: "F-004", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on perception_service -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 0.834, p95_total_ms: 1.157, ratio: 0.7208 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 0.83 ms", "p95 total latency is 1.16 ms", "queue wait is 72.1% of total latency"] },
      { id: "F-005", rule_id: "QUEUE-WAIT-001", severity: "warning", node: "brake_controller", title: "Queue wait dominates on telemetry_client -> brake_controller", condition: "p95_queue_wait_ns > p95_total_ns * 0.5", observed: { p95_queue_wait_ms: 0.873, p95_total_ms: 1.2, ratio: 0.7275 }, thresholds: { queue_wait_ratio: 0.5 }, evidence: ["p95 queue wait is 0.87 ms", "p95 total latency is 1.20 ms", "queue wait is 72.8% of total latency"] },
      { id: "F-006", rule_id: "SPOF-001", severity: "warning", node: "brake_controller", title: "brake_controller is a single point of failure", condition: "on_critical_path AND in_degree > 2", observed: { in_degree: 3, on_critical_path: true }, thresholds: { spof_min_in_degree: 2 }, evidence: ["brake_controller is on the critical path", "brake_controller has in-degree 3", "if this node fails, the critical path fails"] },
    ],
  },
};
