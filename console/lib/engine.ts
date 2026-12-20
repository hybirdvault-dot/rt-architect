// lib/engine.ts
// Deterministic RTArchitect analysis engine — a TypeScript port of the
// reference Python implementation (parser / metrics / graph / rules).
//
// Identical inputs always produce identical findings. No wall-clock input,
// no randomness in the rule path. The only randomness lives in the bootstrap
// CI helper, and that is locked to a seeded LCG (seed 0) so it is reproducible
// too.

// ---------------------------------------------------------------------------
// Types — mirror the locked RTARCH v1 event schema + the verdict wire format.
// ---------------------------------------------------------------------------

export type Phase = "SEND" | "RECV" | "REPLY";

export interface RTArchEvent {
  v: number;
  ts_ns: number;
  phase: Phase;
  trace_id: number;
  msg_id: number;
  src_pid: number;
  src_name: string;
  dst_pid: number;
  dst_name: string;
  msg_type: string;
  prio: number;
}

export interface ServiceGraph {
  nodes: string[];
  edges: { src: string; dst: string; msg_types: string[] }[];
  inDegree: Record<string, number>;
  outDegree: Record<string, number>;
}

export interface EdgeMetrics {
  src_name: string;
  dst_name: string;
  edge: string; // "src->dst"
  msg_type: string;
  count: number;
  queue_wait_ns: number[]; // raw samples (kept for bootstrap)
  processing_ns: number[];
  total_ns: number[];
  p50_queue_wait_ns: number;
  p95_queue_wait_ns: number;
  p99_queue_wait_ns: number;
  p50_processing_ns: number;
  p95_processing_ns: number;
  p99_processing_ns: number;
  p50_total_ns: number;
  p95_total_ns: number;
  p99_total_ns: number;
}

export interface NodeMetrics {
  name: string;
  in_degree: number;
  out_degree: number;
  p95_processing_ns: number;
  total_messages_received: number;
  on_critical_path: boolean;
  high_priority_blocked_count: number;
  low_priority_work_ratio: number;
}

export type Severity = "critical" | "warning" | "info";

export interface Finding {
  id: string; // F-001 ...
  rule_id: string;
  severity: Severity;
  title: string;
  condition: string;
  node: string | null;
  edge: string | null;
  observed: Record<string, unknown>;
  thresholds: Record<string, unknown>;
  evidence: string[];
  recommendation: string;
}

export interface ScenarioThresholds {
  max_in_degree: number;
  processing_deadline_fraction: number;
  low_priority_work_ratio: number;
  queue_wait_ratio: number;
  spof_min_in_degree: number;
  priority_threshold: number;
  blocked_queue_wait_ratio: number;
}

export interface Scenario {
  scenario: string;
  deadline_ms: number;
  critical_path: string[];
  thresholds: ScenarioThresholds;
}

export interface BootstrapResult {
  ci_low_ns: number;
  ci_high_ns: number;
  distribution_ns: number[]; // sorted resampled p95s
  resamples: number;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

const RTARCH_MARKER = "RTARCH";

// The locked RTARCH v1 vocabulary. Rejecting unknown msg_types defends
// against truncated final fields (a cut-off "BRAKE_CMD" that would otherwise
// be silently accepted as "BRAKE").
export const KNOWN_MSG_TYPES: ReadonlySet<string> = new Set([
  "SENSOR_FRAME", "BRAKE_CMD", "TELEMETRY_REQ", "DIAG_REQ",
  "SENSOR_ACK", "BRAKE_ACK", "TELEMETRY_ACK", "DIAG_ACK",
  "CALIB_REQ", "CALIB_ACK", "CONFIG_REQ", "CONFIG_ACK",
  "DOSE_CMD", "DOSE_ACK", "FLOW_READING", "FLOW_ACK",
  "JOINT_FRAME", "JOINT_ACK", "LOG_REQ", "LOG_ACK",
  "MAINT_REQ", "MAINT_ACK", "TORQUE_CMD", "TORQUE_ACK",
]);

const REQUIRED_FIELDS = [
  "v", "ts_ns", "phase", "trace_id", "msg_id", "src_pid", "src_name",
  "dst_pid", "dst_name", "msg_type", "prio",
] as const;

const KEY_VALUE_RE = /(\w+)=(\S+)/g;
const RTARCH_LINE_RE = /RTARCH\s+(.+)$/;

export interface ParseStats {
  events: number;
  skipped: number;
  lines: number; // RTARCH-marked lines seen
}

/** Parse a raw slog2 capture (already-decoded text) into RTArchEvents. */
export function parseLog(text: string): { events: RTArchEvent[]; stats: ParseStats } {
  const events: RTArchEvent[] = [];
  let skipped = 0;
  let lines = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    if (!rawLine.includes(RTARCH_MARKER)) continue;
    lines++;
    const ev = parseEvent(rawLine);
    if (ev === null) {
      skipped++;
    } else {
      events.push(ev);
    }
  }

  return { events, stats: { events: events.length, skipped, lines } };
}

/** Parse one RTARCH line; returns null when malformed. */
export function parseEvent(line: string): RTArchEvent | null {
  const m = RTARCH_LINE_RE.exec(line.trim());
  if (!m) return null;

  const pairs: Record<string, string> = {};
  let kv: RegExpExecArray | null;
  KEY_VALUE_RE.lastIndex = 0;
  while ((kv = KEY_VALUE_RE.exec(m[1])) !== null) {
    pairs[kv[1]] = kv[2];
  }

  for (const f of REQUIRED_FIELDS) {
    if (!(f in pairs)) return null;
  }

  const phase = pairs.phase as Phase;
  if (phase !== "SEND" && phase !== "RECV" && phase !== "REPLY") return null;

  let event: RTArchEvent;
  try {
    event = {
      v: parseInt(pairs.v, 10),
      ts_ns: parseInt(pairs.ts_ns, 10),
      phase,
      trace_id: parseInt(pairs.trace_id, 10),
      msg_id: parseInt(pairs.msg_id, 10),
      src_pid: parseInt(pairs.src_pid, 10),
      src_name: pairs.src_name,
      dst_pid: parseInt(pairs.dst_pid, 10),
      dst_name: pairs.dst_name,
      msg_type: pairs.msg_type,
      prio: parseInt(pairs.prio, 10),
    };
  } catch {
    return null;
  }

  for (const k of ["v", "ts_ns", "trace_id", "msg_id", "src_pid", "dst_pid", "prio"]) {
    if (Number.isNaN((event as unknown as Record<string, number>)[k])) return null;
  }
  if (!KNOWN_MSG_TYPES.has(event.msg_type)) return null;

  return event;
}

// ---------------------------------------------------------------------------
// Percentile — nearest-rank, as specified: index = ceil(p/100 * n) - 1,
// clamped to [0, n-1]. This is the exact form that reproduces the committed
// report.json metrics (verified against the published capture).
// ---------------------------------------------------------------------------

export function percentile(data: number[], p: number): number {
  if (data.length === 0) return 0;
  const ordered = [...data].sort((a, b) => a - b);
  const idx = Math.min(Math.ceil((ordered.length * p) / 100) - 1, ordered.length - 1);
  return ordered[Math.max(0, idx)];
}

// ---------------------------------------------------------------------------
// Service graph
// ---------------------------------------------------------------------------

export function buildGraph(events: RTArchEvent[]): ServiceGraph {
  const nodes = new Set<string>();
  const edgeSet = new Map<string, Set<string>>();
  const inDegree: Record<string, number> = {};
  const outDegree: Record<string, number> = {};

  for (const ev of events) {
    if (ev.phase === "REPLY") continue;
    nodes.add(ev.src_name);
    nodes.add(ev.dst_name);

    const key = `${ev.src_name}->${ev.dst_name}`;
    if (!edgeSet.has(key)) edgeSet.set(key, new Set());
    edgeSet.get(key)!.add(ev.msg_type);
  }

  // distinct source -> distinct destination (in_degree counts distinct senders)
  const sourcesByDst: Record<string, Set<string>> = {};
  const dstsBySrc: Record<string, Set<string>> = {};
  for (const key of edgeSet.keys()) {
    const [src, dst] = key.split("->", 2);
    if (!sourcesByDst[dst]) sourcesByDst[dst] = new Set();
    sourcesByDst[dst].add(src);
    if (!dstsBySrc[src]) dstsBySrc[src] = new Set();
    dstsBySrc[src].add(dst);
  }
  for (const n of nodes) {
    inDegree[n] = sourcesByDst[n]?.size ?? 0;
    outDegree[n] = dstsBySrc[n]?.size ?? 0;
  }

  const edges = [...edgeSet.entries()].map(([key, types]) => {
    const [src, dst] = key.split("->", 2);
    return { src, dst, msg_types: [...types].sort() };
  });

  return {
    nodes: [...nodes].sort(),
    edges,
    inDegree,
    outDegree,
  };
}

// ---------------------------------------------------------------------------
// Latency triples
// ---------------------------------------------------------------------------

function groupTriples(events: RTArchEvent[]): Map<string, Record<Phase, RTArchEvent>> {
  const triples = new Map<string, Record<Phase, RTArchEvent>>();
  for (const ev of events) {
    const key = `${ev.trace_id}:${ev.msg_id}`;
    let bucket = triples.get(key);
    if (!bucket) {
      bucket = {} as Record<Phase, RTArchEvent>;
      triples.set(key, bucket);
    }
    bucket[ev.phase] = ev;
  }
  return triples;
}

function completedTriples(
  triples: Map<string, Record<Phase, RTArchEvent>>,
): [RTArchEvent, RTArchEvent, RTArchEvent][] {
  const out: [RTArchEvent, RTArchEvent, RTArchEvent][] = [];
  for (const phases of triples.values()) {
    if (phases.SEND && phases.RECV && phases.REPLY) {
      out.push([phases.SEND, phases.RECV, phases.REPLY]);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Edge metrics
// ---------------------------------------------------------------------------

export function computeEdgeMetrics(events: RTArchEvent[]): Map<string, EdgeMetrics> {
  const triples = groupTriples(events);
  const queueByEdge = new Map<string, number[]>();
  const procByEdge = new Map<string, number[]>();
  const totalByEdge = new Map<string, number[]>();
  const typesByEdge = new Map<string, Set<string>>();

  for (const [send, recv, reply] of completedTriples(triples)) {
    const key = `${send.src_name}->${recv.dst_name}`;
    if (!queueByEdge.has(key)) {
      queueByEdge.set(key, []);
      procByEdge.set(key, []);
      totalByEdge.set(key, []);
      typesByEdge.set(key, new Set());
    }
    queueByEdge.get(key)!.push(recv.ts_ns - send.ts_ns);
    procByEdge.get(key)!.push(reply.ts_ns - recv.ts_ns);
    totalByEdge.get(key)!.push(reply.ts_ns - send.ts_ns);
    typesByEdge.get(key)!.add(send.msg_type);
  }

  const metrics = new Map<string, EdgeMetrics>();
  const keys = [...queueByEdge.keys()].sort();
  for (const key of keys) {
    const [src, dst] = key.split("->", 2);
    const queue = queueByEdge.get(key)!;
    const processing = procByEdge.get(key)!;
    const total = totalByEdge.get(key)!;
    metrics.set(key, {
      src_name: src,
      dst_name: dst,
      edge: key,
      msg_type: [...typesByEdge.get(key)!].sort().join(","),
      count: queue.length,
      queue_wait_ns: queue,
      processing_ns: processing,
      total_ns: total,
      p50_queue_wait_ns: percentile(queue, 50),
      p95_queue_wait_ns: percentile(queue, 95),
      p99_queue_wait_ns: percentile(queue, 99),
      p50_processing_ns: percentile(processing, 50),
      p95_processing_ns: percentile(processing, 95),
      p99_processing_ns: percentile(processing, 99),
      p50_total_ns: percentile(total, 50),
      p95_total_ns: percentile(total, 95),
      p99_total_ns: percentile(total, 99),
    });
  }
  return metrics;
}

// ---------------------------------------------------------------------------
// Node metrics
// ---------------------------------------------------------------------------

export function computeNodeMetrics(
  graph: ServiceGraph,
  edgeMetrics: Map<string, EdgeMetrics>,
  events: RTArchEvent[],
  scenario: Scenario,
): Map<string, NodeMetrics> {
  const thresholds = scenario.thresholds;
  const deadlineNs = Math.round(scenario.deadline_ms * 1e6);
  const priorityThreshold = thresholds.priority_threshold;
  const blockedThresholdNs = Math.round(deadlineNs * thresholds.blocked_queue_wait_ratio);
  const criticalPath = new Set(scenario.critical_path);
  const triples = groupTriples(events);

  // received priority buckets (from RECV events)
  const received: Record<string, { high: number; low: number; total: number }> = {};
  for (const ev of events) {
    if (ev.phase !== "RECV") continue;
    if (!received[ev.dst_name]) received[ev.dst_name] = { high: 0, low: 0, total: 0 };
    const b = received[ev.dst_name];
    b.total += 1;
    if (ev.prio >= priorityThreshold) b.high += 1;
    else b.low += 1;
  }

  // blocked high-priority requests + processing samples
  const blocked: Record<string, number> = {};
  const processingSamples: Record<string, number[]> = {};
  for (const [send, recv, reply] of completedTriples(triples)) {
    if (!processingSamples[recv.dst_name]) processingSamples[recv.dst_name] = [];
    processingSamples[recv.dst_name].push(reply.ts_ns - recv.ts_ns);
    if (recv.prio >= priorityThreshold) {
      const queueWait = recv.ts_ns - send.ts_ns;
      if (queueWait > blockedThresholdNs) {
        blocked[recv.dst_name] = (blocked[recv.dst_name] ?? 0) + 1;
      }
    }
  }

  const nodeMetrics = new Map<string, NodeMetrics>();
  for (const node of graph.nodes) {
    const incoming = [...edgeMetrics.values()].filter((em) => em.dst_name === node);
    const totalReceived = incoming.reduce((s, em) => s + em.count, 0);
    const p95Processing = percentile(processingSamples[node] ?? [], 95);
    const nr = received[node] ?? { high: 0, low: 0, total: 0 };
    const lowRatio = nr.total > 0 ? nr.low / nr.total : 0;

    nodeMetrics.set(node, {
      name: node,
      in_degree: graph.inDegree[node] ?? 0,
      out_degree: graph.outDegree[node] ?? 0,
      p95_processing_ns: p95Processing,
      total_messages_received: totalReceived,
      on_critical_path: criticalPath.has(node),
      high_priority_blocked_count: blocked[node] ?? 0,
      low_priority_work_ratio: Math.round(lowRatio * 10000) / 10000,
    });
  }
  return nodeMetrics;
}

// ---------------------------------------------------------------------------
// Bootstrap 95% CI — seeded LCG, deterministic.
// ---------------------------------------------------------------------------

// Simple LCG (glibc-ish constants) seeded at 0. Pure, no Math.random.
class LCG {
  private state: number;
  constructor(seed: number) {
    // force unsigned 31-bit seed
    this.state = seed & 0x7fffffff;
  }
  next(): number {
    // state = (state * 1103515245 + 12345) mod 2^31
    this.state = (Math.imul(this.state, 1103515245) + 12345) & 0x7fffffff;
    return this.state / 0x80000000;
  }
}

/**
 * Bootstrap 95% CI for the p95 of `samples`.
 *  - resamples (default 2000), seed 0
 *  - each resample: sample n values with replacement, take p95
 *  - CI = [2.5th, 97.5th] percentile of the resampled-p95 distribution
 */
export function bootstrapP95CI(
  samples: number[],
  resamples = 2000,
  seed = 0,
): BootstrapResult {
  const n = samples.length;
  if (n === 0) {
    return { ci_low_ns: 0, ci_high_ns: 0, distribution_ns: [], resamples };
  }
  const rng = new LCG(seed);
  const dist: number[] = new Array(resamples);
  for (let i = 0; i < resamples; i++) {
    // sample n with replacement
    const bucket = new Array(n);
    for (let j = 0; j < n; j++) {
      const idx = Math.min(Math.floor(rng.next() * n), n - 1);
      bucket[j] = samples[idx];
    }
    dist[i] = percentile(bucket, 95);
  }
  dist.sort((a, b) => a - b);
  return {
    ci_low_ns: percentile(dist, 2.5),
    ci_high_ns: percentile(dist, 97.5),
    distribution_ns: dist,
    resamples,
  };
}

// ---------------------------------------------------------------------------
// The 5 deterministic rules
// ---------------------------------------------------------------------------

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

function roundMs(ns: number): number {
  return Math.round((ns / 1e6) * 1000) / 1000;
}

export function runRules(
  nodeMetrics: Map<string, NodeMetrics>,
  edgeMetrics: Map<string, EdgeMetrics>,
  scenario: Scenario,
): Finding[] {
  const thresholds = scenario.thresholds;
  const deadlineNs = Math.round(scenario.deadline_ms * 1e6);

  const raw: Finding[] = [];
  raw.push(...ruleCriticalPath(nodeMetrics, scenario, deadlineNs));
  raw.push(...ruleBottleneck(nodeMetrics, deadlineNs, thresholds));
  raw.push(...ruleHeadOfLine(nodeMetrics, thresholds));
  raw.push(...ruleQueueWait(edgeMetrics, thresholds));
  raw.push(...ruleSpof(nodeMetrics, thresholds));

  return finalize(raw);
}

function finalize(findings: Finding[]): Finding[] {
  const dedup = new Map<string, Finding>();
  for (const f of findings) {
    const key = `${f.rule_id}|${f.node ?? ""}|${f.title}`;
    if (!dedup.has(key)) dedup.set(key, f);
  }
  const ordered = [...dedup.values()].sort((a, b) => {
    const s = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (s !== 0) return s;
    const n = (a.node ?? "").localeCompare(b.node ?? "");
    if (n !== 0) return n;
    return a.rule_id.localeCompare(b.rule_id);
  });
  ordered.forEach((f, i) => {
    f.id = `F-${String(i + 1).padStart(3, "0")}`;
  });
  return ordered;
}

function ruleCriticalPath(
  nodeMetrics: Map<string, NodeMetrics>,
  scenario: Scenario,
  deadlineNs: number,
): Finding[] {
  const out: Finding[] = [];
  for (const name of scenario.critical_path) {
    const nm = nodeMetrics.get(name);
    if (!nm) continue;
    if (nm.p95_processing_ns <= deadlineNs) continue;
    out.push({
      id: "",
      rule_id: "CRITICAL-PATH-001",
      severity: "critical",
      title: `${name} violates the critical path deadline`,
      condition: "p95_processing_ns > deadline_ns",
      node: name,
      edge: null,
      observed: {
        p95_processing_ns: nm.p95_processing_ns,
        p95_processing_ms: roundMs(nm.p95_processing_ns),
        deadline_ns: deadlineNs,
        deadline_ms: deadlineNs / 1e6,
      },
      thresholds: { deadline_ns: deadlineNs },
      evidence: [
        `${name} p95 processing time is ${(nm.p95_processing_ns / 1e6).toFixed(2)} ms`,
        `the critical path deadline is ${(deadlineNs / 1e6).toFixed(2)} ms`,
        "processing time exceeds the deadline",
      ],
      recommendation:
        "Identify the worst edge on the critical path and reduce its latency.",
    });
  }
  return out;
}

function ruleBottleneck(
  nodeMetrics: Map<string, NodeMetrics>,
  deadlineNs: number,
  t: ScenarioThresholds,
): Finding[] {
  const out: Finding[] = [];
  const floor = deadlineNs * t.processing_deadline_fraction;
  for (const nm of nodeMetrics.values()) {
    if (nm.in_degree <= t.max_in_degree) continue;
    if (nm.p95_processing_ns <= floor) continue;
    out.push({
      id: "",
      rule_id: "BOTTLENECK-001",
      severity: "critical",
      title: `${nm.name} is an architectural bottleneck`,
      condition: `in_degree > ${t.max_in_degree} AND p95_processing_ns > deadline_ns * ${t.processing_deadline_fraction}`,
      node: nm.name,
      edge: null,
      observed: {
        in_degree: nm.in_degree,
        p95_processing_ns: nm.p95_processing_ns,
        p95_processing_ms: roundMs(nm.p95_processing_ns),
        deadline_ms: deadlineNs / 1e6,
      },
      thresholds: {
        max_in_degree: t.max_in_degree,
        processing_deadline_fraction: t.processing_deadline_fraction,
      },
      evidence: [
        `${nm.name} has in-degree ${nm.in_degree} (>${t.max_in_degree})`,
        `${nm.name} p95 processing time is ${(nm.p95_processing_ns / 1e6).toFixed(2)} ms`,
        `the deadline is ${(deadlineNs / 1e6).toFixed(2)} ms`,
        `processing exceeds ${Math.round(t.processing_deadline_fraction * 100)}% of the deadline`,
      ],
      recommendation:
        "Split the service into fast-path and slow-path handlers, or separate high-priority control traffic from low-priority telemetry traffic.",
    });
  }
  return out;
}

function ruleHeadOfLine(
  nodeMetrics: Map<string, NodeMetrics>,
  t: ScenarioThresholds,
): Finding[] {
  const out: Finding[] = [];
  for (const nm of nodeMetrics.values()) {
    if (nm.high_priority_blocked_count <= 0) continue;
    if (nm.low_priority_work_ratio <= t.low_priority_work_ratio) continue;
    out.push({
      id: "",
      rule_id: "HEAD-OF-LINE-001",
      severity: "warning",
      title: `${nm.name} has head-of-line blocking`,
      condition: `high_priority_blocked_count > 0 AND low_priority_work_ratio > ${t.low_priority_work_ratio}`,
      node: nm.name,
      edge: null,
      observed: {
        high_priority_blocked_count: nm.high_priority_blocked_count,
        low_priority_work_ratio: nm.low_priority_work_ratio,
      },
      thresholds: { low_priority_work_ratio: t.low_priority_work_ratio },
      evidence: [
        `${nm.name} blocked ${nm.high_priority_blocked_count} high-priority request(s)`,
        `low-priority work is ${(nm.low_priority_work_ratio * 100).toFixed(1)}% of received traffic (threshold ${Math.round(t.low_priority_work_ratio * 100)}%)`,
      ],
      recommendation:
        "Use a priority-based message queue or separate channels so low-priority traffic cannot starve high-priority requests.",
    });
  }
  return out;
}

function ruleQueueWait(
  edgeMetrics: Map<string, EdgeMetrics>,
  t: ScenarioThresholds,
): Finding[] {
  const out: Finding[] = [];
  for (const em of edgeMetrics.values()) {
    if (em.p95_total_ns <= 0) continue;
    const ratio = em.p95_queue_wait_ns / em.p95_total_ns;
    if (ratio <= t.queue_wait_ratio) continue;
    out.push({
      id: "",
      rule_id: "QUEUE-WAIT-001",
      severity: "warning",
      title: `Queue wait dominates on ${em.src_name} -> ${em.dst_name}`,
      condition: `p95_queue_wait_ns > p95_total_ns * ${t.queue_wait_ratio}`,
      node: em.dst_name,
      edge: em.edge,
      observed: {
        p95_queue_wait_ns: em.p95_queue_wait_ns,
        p95_queue_wait_ms: roundMs(em.p95_queue_wait_ns),
        p95_total_ns: em.p95_total_ns,
        p95_total_ms: roundMs(em.p95_total_ns),
        ratio: Math.round(ratio * 10000) / 10000,
      },
      thresholds: { queue_wait_ratio: t.queue_wait_ratio },
      evidence: [
        `p95 queue wait is ${(em.p95_queue_wait_ns / 1e6).toFixed(2)} ms`,
        `p95 total latency is ${(em.p95_total_ns / 1e6).toFixed(2)} ms`,
        `queue wait is ${(ratio * 100).toFixed(1)}% of total latency`,
      ],
      recommendation:
        "Reduce server load or increase the server thread pool; the receiver is spending more time waiting than the sender spends working.",
    });
  }
  return out;
}

function ruleSpof(
  nodeMetrics: Map<string, NodeMetrics>,
  t: ScenarioThresholds,
): Finding[] {
  const out: Finding[] = [];
  for (const nm of nodeMetrics.values()) {
    if (!nm.on_critical_path) continue;
    if (nm.in_degree <= t.spof_min_in_degree) continue;
    out.push({
      id: "",
      rule_id: "SPOF-001",
      severity: "warning",
      title: `${nm.name} is a single point of failure`,
      condition: `on_critical_path AND in_degree > ${t.spof_min_in_degree}`,
      node: nm.name,
      edge: null,
      observed: { in_degree: nm.in_degree, on_critical_path: nm.on_critical_path },
      thresholds: { spof_min_in_degree: t.spof_min_in_degree },
      evidence: [
        `${nm.name} is on the critical path`,
        `${nm.name} has in-degree ${nm.in_degree}`,
        "if this node fails, the critical path fails",
      ],
      recommendation:
        "Add redundancy or failover for this service, or distribute its responsibility across independent services.",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

export const BRAKE_DEMO: Scenario = {
  scenario: "brake_demo",
  deadline_ms: 5.0,
  critical_path: ["sensor_service", "perception_service", "brake_controller"],
  thresholds: {
    max_in_degree: 2,
    processing_deadline_fraction: 0.5,
    low_priority_work_ratio: 0.4,
    queue_wait_ratio: 0.5,
    spof_min_in_degree: 2,
    priority_threshold: 20,
    blocked_queue_wait_ratio: 0.2,
  },
};

export const MEDICAL_PUMP: Scenario = {
  scenario: "medical_pump",
  deadline_ms: 2.0,
  critical_path: ["sensor_service", "pump_controller", "alarm_service"],
  thresholds: {
    max_in_degree: 3,
    processing_deadline_fraction: 0.4,
    low_priority_work_ratio: 0.3,
    queue_wait_ratio: 0.4,
    spof_min_in_degree: 2,
    priority_threshold: 20,
    blocked_queue_wait_ratio: 0.2,
  },
};

// ---------------------------------------------------------------------------
// Full analysis — parse + graph + metrics + rules, returns everything.
// ---------------------------------------------------------------------------

export interface AnalysisResult {
  events: RTArchEvent[];
  stats: ParseStats;
  graph: ServiceGraph;
  edgeMetrics: Map<string, EdgeMetrics>;
  nodeMetrics: Map<string, NodeMetrics>;
  findings: Finding[];
}

export function analyzeLog(text: string, scenario: Scenario = BRAKE_DEMO): AnalysisResult {
  const { events, stats } = parseLog(text);
  const graph = buildGraph(events);
  const edgeMetrics = computeEdgeMetrics(events);
  const nodeMetrics = computeNodeMetrics(graph, edgeMetrics, events, scenario);
  const findings = runRules(nodeMetrics, edgeMetrics, scenario);
  return { events, stats, graph, edgeMetrics, nodeMetrics, findings };
}

// ---------------------------------------------------------------------------
// Finding equivalence — used to verify the live engine agrees with report.json.
// ---------------------------------------------------------------------------

/** A stable signature string for a finding, ignoring its assigned id. */
export function findingSignature(f: Finding): string {
  return `${f.rule_id}|${f.severity}|${f.node ?? ""}|${f.title}`;
}

/** True when two ordered finding lists are signature-equal (same set, any order). */
export function findingsAgree(a: Finding[], b: Finding[]): boolean {
  if (a.length !== b.length) return false;
  const sa = new Set(a.map(findingSignature));
  const sb = new Set(b.map(findingSignature));
  if (sa.size !== sb.size) return false;
  for (const s of sa) if (!sb.has(s)) return false;
  return true;
}
