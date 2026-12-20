// lib/data.ts
// Live-fetch data layer + the report.json wire types + verdict assembly.
//
// All data is fetched at runtime from public raw.githubusercontent.com URLs.
// No installed data, no database. report.json is the primary source for all
// 6 tools; the deterministic engine (lib/engine.ts) recomputes findings from
// the raw fetched log to prove the live engine agrees with the committed
// verdict.

import {
  analyzeLog,
  BRAKE_DEMO,
  MEDICAL_PUMP,
  findingsAgree,
  bootstrapP95CI,
  type Finding,
  type Scenario,
} from "./engine";

// ---------------------------------------------------------------------------
// Source URLs (public GitHub raw). Fetched client-side.
// ---------------------------------------------------------------------------

export const REPORT_URL =
  "https://raw.githubusercontent.com/hybirdvault-dot/rt-architect/master/docs/demo/report.json";
export const FLAWED_LOG_URL =
  "https://raw.githubusercontent.com/hybirdvault-dot/rt-architect/master/examples/logs/real_qnx_flawed_slog2.txt";
export const FIXED_LOG_URL =
  "https://raw.githubusercontent.com/hybirdvault-dot/rt-architect/master/examples/logs/real_qnx_fixed_slog2.txt";

// ---------------------------------------------------------------------------
// report.json wire types (the committed capture).
// ---------------------------------------------------------------------------

export interface ReportProvenance {
  path: string;
  sha256: string;
  size: number;
}

export interface ReportFinding {
  id: string;
  rule_id: string;
  severity: "critical" | "warning" | "info";
  node: string | null;
  title: string;
  condition: string;
  observed: Record<string, unknown>;
  thresholds: Record<string, unknown>;
  evidence: string[];
}

export interface ReportNode {
  name: string;
  in_degree: number;
  out_degree: number;
  p95_processing_ms: number;
  messages: number;
  critical: boolean;
  high_blocked: number;
  low_ratio: number;
}

export interface ReportEdge {
  edge: string;
  src: string;
  dst: string;
  msg_type: string;
  n: number;
  p95_queue_ms: number;
  p95_processing_ms: number;
  p95_total_ms: number;
  ci_ms: [number, number];
}

export interface ReportSide {
  label: string;
  log: string;
  events: number;
  counts: { critical: number; warning: number; info: number };
  provenance: ReportProvenance;
  findings: ReportFinding[];
  nodes: ReportNode[];
  edges: ReportEdge[];
}

export interface ReportThresholds {
  blocked_queue_wait_ratio: number;
  low_priority_work_ratio: number;
  max_in_degree: number;
  priority_threshold: number;
  processing_deadline_fraction: number;
  queue_wait_ratio: number;
  spof_min_in_degree: number;
}

export interface Report {
  scenario: string;
  deadline_ms: number;
  thresholds: ReportThresholds;
  flawed: ReportSide;
  fixed: ReportSide;
}

// ---------------------------------------------------------------------------
// Verdict — the export/agent wire format. Built from a ReportSide.
// ---------------------------------------------------------------------------

export interface VerdictFinding {
  id: string;
  rule_id: string;
  severity: "critical" | "warning" | "info";
  node: string | null;
  edge: string | null;
  title: string;
  condition: string;
  observed: Record<string, unknown>;
  threshold: Record<string, unknown>;
}

export interface VerdictNodeMetric {
  service: string;
  in_degree: number;
  p95_processing_ms: number;
  msg_count: number;
  critical: boolean;
  high_blocked: number;
}

export interface VerdictEdgeMetric {
  edge: string;
  n: number;
  p95_queue_ms: number;
  ci_low_ms: number;
  ci_high_ms: number;
  p95_proc_ms: number;
}

export interface Verdict {
  scenario: string;
  deadline_ms: number;
  critical_path: string[];
  source: { path: string; size: number; sha256: string };
  events_count: number;
  findings: VerdictFinding[];
  node_metrics: VerdictNodeMetric[];
  edge_metrics: VerdictEdgeMetric[];
}

// ---------------------------------------------------------------------------
// Scenario resolution from a Report.
// ---------------------------------------------------------------------------

export function scenarioFromReport(report: Report): Scenario {
  const base = report.scenario === "medical_pump" ? MEDICAL_PUMP : BRAKE_DEMO;
  // Trust the committed deadline + thresholds, keep the known critical_path.
  return {
    ...base,
    deadline_ms: report.deadline_ms,
    thresholds: { ...base.thresholds, ...report.thresholds },
  };
}

/** Derive the critical path from a ReportSide's node `critical` flags. */
export function criticalPathFromSide(side: ReportSide): string[] {
  return side.nodes.filter((n) => n.critical).map((n) => n.name);
}

// ---------------------------------------------------------------------------
// Verdict assembly.
// ---------------------------------------------------------------------------

/** Build a Finding[] (engine shape) from a ReportSide's committed findings. */
export function findingsFromSide(side: ReportSide): Finding[] {
  return side.findings.map((f) => ({
    id: f.id,
    rule_id: f.rule_id,
    severity: f.severity,
    title: f.title,
    condition: f.condition,
    node: f.node ?? null,
    edge: deriveEdgeFromTitle(f.title),
    observed: f.observed ?? {},
    thresholds: f.thresholds ?? {},
    evidence: f.evidence ?? [],
    recommendation: "",
  }));
}

/** QUEUE-WAIT-001 titles encode the edge: "Queue wait dominates on A -> B". */
export function deriveEdgeFromTitle(title: string): string | null {
  const m = title.match(/Queue wait dominates on (.+?) -> (.+)/);
  if (!m) return null;
  return `${m[1]}->${m[2]}`;
}

/** Build the export/agent verdict from a committed ReportSide. */
export function buildVerdict(report: Report, side: ReportSide): Verdict {
  const findings: VerdictFinding[] = side.findings.map((f) => ({
    id: f.id,
    rule_id: f.rule_id,
    severity: f.severity,
    node: f.node ?? null,
    edge: deriveEdgeFromTitle(f.title),
    title: f.title,
    condition: f.condition,
    observed: f.observed ?? {},
    threshold: f.thresholds ?? {},
  }));

  const node_metrics: VerdictNodeMetric[] = side.nodes.map((n) => ({
    service: n.name,
    in_degree: n.in_degree,
    p95_processing_ms: n.p95_processing_ms,
    msg_count: n.messages,
    critical: n.critical,
    high_blocked: n.high_blocked,
  }));

  const edge_metrics: VerdictEdgeMetric[] = side.edges.map((e) => ({
    edge: e.edge,
    n: e.n,
    p95_queue_ms: e.p95_queue_ms,
    ci_low_ms: e.ci_ms[0],
    ci_high_ms: e.ci_ms[1],
    p95_proc_ms: e.p95_processing_ms,
  }));

  return {
    scenario: report.scenario,
    deadline_ms: report.deadline_ms,
    critical_path: criticalPathFromSide(side),
    source: {
      path: side.provenance.path,
      size: side.provenance.size,
      sha256: side.provenance.sha256,
    },
    events_count: side.events,
    findings,
    node_metrics,
    edge_metrics,
  };
}

// ---------------------------------------------------------------------------
// Live recompute — runs the deterministic engine on the fetched raw log and
// reports whether it agrees with the committed ReportSide.
// ---------------------------------------------------------------------------

export interface RecomputeResult {
  agree: boolean;
  engineFindingCount: number;
  committedFindingCount: number;
  eventsParsed: number;
  skipped: number;
}

export function recomputeAgainst(
  logText: string,
  side: ReportSide,
  scenario: Scenario,
): RecomputeResult {
  const analysis = analyzeLog(logText, scenario);
  const committed = findingsFromSide(side);
  return {
    agree: findingsAgree(analysis.findings, committed),
    engineFindingCount: analysis.findings.length,
    committedFindingCount: committed.length,
    eventsParsed: analysis.stats.events,
    skipped: analysis.stats.skipped,
  };
}

// ---------------------------------------------------------------------------
// Bootstrap sparkline data — drives the ASCII resample distribution.
// Computed from the raw log so the sparkline reflects a real resample.
// ---------------------------------------------------------------------------

export interface EdgeCIModel {
  edge: string;
  n: number;
  committedLowMs: number;
  committedHighMs: number;
  pointMs: number;
  liveLowMs: number;
  liveHighMs: number;
  spark: string; // ASCII sparkline of the resample distribution
}

const SPARK_GLYPHS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

/** Build a 16-bin ASCII sparkline from a sorted distribution (ns values). */
export function sparkline(distributionNs: number[], bins = 16): string {
  if (distributionNs.length === 0) return "";
  const lo = distributionNs[0];
  const hi = distributionNs[distributionNs.length - 1];
  const span = hi - lo || 1;
  const counts = new Array(bins).fill(0);
  for (const v of distributionNs) {
    let b = Math.floor(((v - lo) / span) * bins);
    if (b >= bins) b = bins - 1;
    if (b < 0) b = 0;
    counts[b]++;
  }
  const max = Math.max(...counts) || 1;
  return counts
    .map((c) => SPARK_GLYPHS[Math.min(SPARK_GLYPHS.length - 1, Math.round((c / max) * (SPARK_GLYPHS.length - 1)))])
    .join("");
}

/** Compute live bootstrap CIs + sparklines for every edge in a log. */
export function computeEdgeCIs(
  logText: string,
  side: ReportSide,
  scenario: Scenario,
): Map<string, EdgeCIModel> {
  const analysis = analyzeLog(logText, scenario);
  const out = new Map<string, EdgeCIModel>();
  for (const re of side.edges) {
    const em = analysis.edgeMetrics.get(re.edge);
    if (!em) continue;
    const boot = bootstrapP95CI(em.queue_wait_ns);
    out.set(re.edge, {
      edge: re.edge,
      n: re.n,
      committedLowMs: re.ci_ms[0],
      committedHighMs: re.ci_ms[1],
      pointMs: re.p95_queue_ms,
      liveLowMs: Math.round((boot.ci_low_ns / 1e6) * 1000) / 1000,
      liveHighMs: Math.round((boot.ci_high_ns / 1e6) * 1000) / 1000,
      spark: sparkline(boot.distribution_ns),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fetch helpers.
// ---------------------------------------------------------------------------

export class FetchError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "FetchError";
  }
}

export async function fetchReport(signal?: AbortSignal): Promise<Report> {
  const res = await fetch(REPORT_URL, { signal });
  if (!res.ok) throw new FetchError(`report.json HTTP ${res.status}`, res.status);
  const data = (await res.json()) as Report;
  if (!data || !data.flawed || !data.fixed) {
    throw new FetchError("report.json missing flawed/fixed sides", res.status);
  }
  return data;
}

export async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new FetchError(`${url} HTTP ${res.status}`, res.status);
  return res.text();
}

// ---------------------------------------------------------------------------
// Trivial helpers used across components.
// ---------------------------------------------------------------------------

export function shortSha(sha: string, len = 12): string {
  return sha.slice(0, len);
}

export function severityCounts(findings: { severity: string }[]): {
  critical: number;
  warning: number;
  info: number;
} {
  const c = { critical: 0, warning: 0, info: 0 };
  for (const f of findings) {
    if (f.severity === "critical") c.critical++;
    else if (f.severity === "warning") c.warning++;
    else c.info++;
  }
  return c;
}
