"use client";

// app/page.tsx
// RTArchitect — interactive verdict console.
// Instagram-inspired single-page dashboard over a deterministic QNX IPC
// verdict. Loads report.json from a public GitHub raw URL at runtime,
// recomputes findings with the live TS engine, and exposes six tools +
// a Z.ai GLM-powered agent panel.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRtarchData } from "@/components/useRtarchData";
import { BootSequence } from "@/components/BootSequence";
import { StatusBar } from "@/components/StatusBar";
import { FindingsList } from "@/components/FindingsList";
import { ComparePanel } from "@/components/ComparePanel";
import { EdgeCIPanel } from "@/components/EdgeCIPanel";
import { ReplayPanel } from "@/components/ReplayPanel";
import { ServiceGraph } from "@/components/ServiceGraph";
import { AgentPanel } from "@/components/AgentPanel";
import { MiniLog } from "@/components/MiniLog";
import { Chip, Panel, Metric, fmtBytes } from "@/components/primitives";
import {
  buildVerdict,
  shortSha,
  severityCounts,
  findingsFromSide,
  type Verdict,
  type ReportSide,
  type EdgeCIModel,
  type RecomputeResult,
} from "@/lib/data";
import { FALLBACK_REPORT } from "@/lib/fallback";
import type { Finding } from "@/lib/engine";

type Tool = "analyze" | "compare" | "drill" | "replay" | "graph";

const TOOLS: { id: Tool; label: string; glyph: string; hint: string }[] = [
  { id: "analyze", label: "Analyze", glyph: "▶", hint: "Filter findings" },
  { id: "compare", label: "Compare", glyph: "⇄", hint: "Flawed vs fixed" },
  { id: "drill", label: "Drill CI", glyph: "◆", hint: "Bootstrap 95%" },
  { id: "replay", label: "Replay", glyph: "↻", hint: "Animate the fix" },
  { id: "graph", label: "Graph", glyph: "◇", hint: "Service topology" },
];

export default function Page() {
  const data = useRtarchData();
  const [activeTool, setActiveTool] = useState<Tool | null>(null);
  const [activeNode, setActiveNode] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [bootProgress, setBootProgress] = useState(0);
  const bootStatus = "Fetching report.json from GitHub raw…";
  const [helpOpen, setHelpOpen] = useState(false);

  // Boot progress animation while in the boot phase.
  useEffect(() => {
    if (data.phase !== "boot") return;
    let p = 0;
    const t = setInterval(() => {
      p = Math.min(92, p + Math.random() * 14 + 4);
      setBootProgress(p);
    }, 120);
    return () => clearInterval(t);
  }, [data.phase]);

  const report = data.report;
  const verdict: Verdict | null = useMemo(() => {
    if (data.verdict) return data.verdict;
    if (data.phase === "error")
      return buildVerdict(FALLBACK_REPORT, FALLBACK_REPORT.flawed);
    return null;
  }, [data.verdict, data.phase]);
  const fixedVerdict: Verdict | null = useMemo(() => {
    if (data.fixedVerdict) return data.fixedVerdict;
    if (data.phase === "error")
      return buildVerdict(FALLBACK_REPORT, FALLBACK_REPORT.fixed);
    return null;
  }, [data.fixedVerdict, data.phase]);

  const side = report?.flawed ?? (data.phase === "error" ? FALLBACK_REPORT.flawed : null);
  const fixedSide = report?.fixed ?? (data.phase === "error" ? FALLBACK_REPORT.fixed : null);

  const counts = useMemo(
    () =>
      side
        ? severityCounts(side.findings)
        : { critical: 0, warning: 0, info: 0 },
    [side],
  );
  const findings = useMemo(() => (side ? findingsFromSide(side) : []), [side]);

  const activate = useCallback((tool: Tool) => {
    setActiveTool(tool);
    requestAnimationFrame(() => {
      const id =
        tool === "analyze"
          ? "panel-findings"
          : tool === "compare"
            ? "panel-compare"
            : tool === "drill"
              ? "panel-drill"
              : tool === "replay"
                ? "panel-replay"
                : "panel-graph";
      const el = document.getElementById(id);
      el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, []);

  const exportVerdict = useCallback(() => {
    if (!verdict) return;
    const json = JSON.stringify(verdict, null, 2);
    const bytes = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(bytes);
    const a = document.createElement("a");
    a.href = url;
    a.download = "verdict.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    const size = new TextEncoder().encode(json).length;
    setToast(
      `verdict.json saved (${fmtBytes(size)}, sha256=${shortSha(verdict.source.sha256)})`,
    );
    setTimeout(() => setToast(null), 4200);
  }, [verdict]);

  // Global keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === "c" || e.key === "C") activate("compare");
      else if (e.key === "r" || e.key === "R") activate("replay");
      else if (e.key === "g" || e.key === "G") activate("graph");
      else if (e.key === "e" || e.key === "E") exportVerdict();
      else if (e.key === "?") setHelpOpen((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activate, exportVerdict]);

  const onSelectNode = useCallback((node: string) => {
    setActiveNode(node);
    setFocusSignal((s) => s + 1);
    const el = document.getElementById("panel-findings");
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  if (data.phase === "boot") {
    return (
      <Shell online={data.online} report={null} recomputeAgree={null} recomputeReady={false}>
        <BootSequence progress={bootProgress} statusText={bootStatus} />
        <FillerFooter />
      </Shell>
    );
  }

  if (data.phase === "error") {
    return (
      <Shell
        online={data.online}
        report={FALLBACK_REPORT}
        recomputeAgree={null}
        recomputeReady={false}
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
          <div
            className="rt-card p-5"
            style={{ borderColor: "var(--critical)" }}
          >
            <div className="mb-2 flex items-center gap-2">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                style={{ background: "var(--critical)" }}
              >
                !
              </span>
              <h2 className="text-sm font-semibold text-fg">Fetch failed</h2>
            </div>
            <p className="text-[13px] text-fg">{data.error ?? "unknown error"}</p>
            <p className="mt-2 text-xs text-fg-2">
              The live GitHub raw fetch could not complete. The deterministic
              verdict is still available from an embedded copy of the committed
              capture below.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="rt-btn-primary" onClick={data.retry}>
                ↻ Retry live fetch
              </button>
              <button
                className="rt-btn-ghost"
                onClick={() => setActiveTool("analyze")}
              >
                ▶ Load embedded verdict
              </button>
            </div>
          </div>
        </div>

        {side && fixedSide && verdict && (
          <Dashboard
            verdict={verdict}
            side={side}
            fixedSide={fixedSide}
            findings={findings}
            counts={counts}
            activeTool={activeTool}
            activeNode={activeNode}
            focusSignal={focusSignal}
            edgeCIs={data.edgeCIs}
            flawedLog={data.flawedLog}
            online={data.online}
            onSelectNode={onSelectNode}
            onActivate={activate}
            onExport={exportVerdict}
            onClearFocus={() => setActiveNode(null)}
            recompute={null}
            embedded
          />
        )}
        <FillerFooter />
      </Shell>
    );
  }

  // ready
  return (
    <Shell
      online={data.online}
      report={report}
      recomputeAgree={data.recompute?.agree ?? null}
      recomputeReady={data.recompute != null}
    >
      {side && fixedSide && verdict && fixedVerdict ? (
        <Dashboard
          verdict={verdict}
          side={side}
          fixedSide={fixedSide}
          findings={findings}
          counts={counts}
          activeTool={activeTool}
          activeNode={activeNode}
          focusSignal={focusSignal}
          edgeCIs={data.edgeCIs}
          flawedLog={data.flawedLog}
          online={data.online}
          onSelectNode={onSelectNode}
          onActivate={activate}
          onExport={exportVerdict}
          onClearFocus={() => setActiveNode(null)}
          recompute={data.recompute}
          embedded={false}
        />
      ) : (
        <div className="p-6 text-sm text-fg-2">No verdict available.</div>
      )}
      {toast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rt-toast"
          role="status"
        >
          ✓ {toast}
        </div>
      )}
      {helpOpen && <HelpOverlay onClose={() => setHelpOpen(false)} />}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Shell — wraps every state with the status bar + footer.
// ---------------------------------------------------------------------------

function Shell({
  online,
  report,
  recomputeAgree,
  recomputeReady,
  children,
}: {
  online: boolean;
  report: {
    scenario: string;
    deadline_ms: number;
    flawed: { events: number; provenance: { sha256: string } };
  } | null;
  recomputeAgree: boolean | null;
  recomputeReady: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      {!online && (
        <div
          className="border-b px-4 py-2 text-xs"
          style={{
            borderColor: "var(--warning)",
            background: "rgba(245,166,35,0.08)",
            color: "#b07300",
          }}
          role="alert"
        >
          <strong>Offline.</strong> Showing the last cached verdict. Live
          recompute is unavailable and the agent route falls back to a
          deterministic summary.
        </div>
      )}
      <StatusBar
        online={online}
        events={report?.flawed.events ?? null}
        sha256={report?.flawed.provenance.sha256 ?? null}
        scenario={report?.scenario ?? null}
        deadlineMs={report?.deadline_ms ?? null}
        recomputeAgree={recomputeAgree}
        recomputeReady={recomputeReady}
      />
      <main className="flex-1">{children}</main>
      <KeymapFooter />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard — the ready console.
// ---------------------------------------------------------------------------

function Dashboard({
  verdict,
  side,
  fixedSide,
  findings,
  counts,
  activeTool,
  activeNode,
  focusSignal,
  edgeCIs,
  flawedLog,
  online,
  onSelectNode,
  onActivate,
  onExport,
  onClearFocus,
  recompute,
  embedded,
}: {
  verdict: Verdict;
  side: ReportSide;
  fixedSide: ReportSide;
  findings: Finding[];
  counts: { critical: number; warning: number; info: number };
  activeTool: Tool | null;
  activeNode: string | null;
  focusSignal: number;
  edgeCIs: Map<string, EdgeCIModel> | null;
  flawedLog: string | null;
  online: boolean;
  onSelectNode: (n: string) => void;
  onActivate: (t: Tool) => void;
  onExport: () => void;
  onClearFocus: () => void;
  recompute: RecomputeResult | null;
  embedded: boolean;
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      {/* HERO */}
      <section className="rt-card rt-reveal mb-6 overflow-hidden p-0">
        <div className="rt-gradient-bar" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="rt-sev rt-sev-info">QNX 8.0</span>
                <span className="rt-sev rt-sev-neutral">{side.label}</span>
                {embedded && (
                  <span className="rt-sev rt-sev-warning">Embedded</span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                QNX System Profiler is a microscope.
                <br />
                <span className="rt-gradient-text">RTArchitect is the architect.</span>
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-fg-2">
                A deterministic verdict over a real QNX{" "}
                <span className="rt-mono font-medium text-fg">slog2</span> capture:
                a service graph, latency metrics with bootstrap 95% CIs, and a
                5-rule engine that names architectural problems. The GLM agent
                explains the verdict — it never replaces the deterministic core.
              </p>
            </div>

            {/* Profile chip */}
            <div className="flex shrink-0 items-center gap-3 rounded-xl border border-edge bg-surface-alt px-4 py-3">
              <div className="rt-avatar">A</div>
              <div className="leading-tight">
                <div className="text-[13px] font-semibold text-fg">Ammar</div>
                <div className="text-[11px] text-fg-2">Builder</div>
              </div>
            </div>
          </div>

          {/* Metric tiles */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Metric
              value={counts.critical}
              label="Critical"
              tone={counts.critical > 0 ? "critical" : "success"}
            />
            <Metric
              value={counts.warning}
              label="Warnings"
              tone={counts.warning > 0 ? "warning" : "default"}
            />
            <Metric
              value={findings.length}
              label="Total findings"
            />
            <Metric
              value={side.events.toLocaleString()}
              label="Events captured"
              tone="accent"
            />
          </div>

          {/* Provenance */}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
            <span>
              <span className="text-fg-3">path</span>{" "}
              <span className="rt-mono text-fg">{side.provenance.path}</span>
            </span>
            <span>
              <span className="text-fg-3">sha256</span>{" "}
              <span className="rt-mono font-medium" style={{ color: "var(--success)" }}>
                {shortSha(side.provenance.sha256)}
              </span>
            </span>
            <span>
              <span className="text-fg-3">size</span>{" "}
              <span className="rt-mono text-fg">{fmtBytes(side.provenance.size)}</span>
            </span>
            {recompute && (
              <span
                className="rt-sev"
                style={
                  recompute.agree
                    ? { background: "rgba(46,204,113,0.10)", color: "var(--success)" }
                    : { background: "rgba(245,166,35,0.12)", color: "#b07300" }
                }
                title="Live TS engine recompute vs. committed verdict"
              >
                Engine {recompute.agree ? "✓" : "△"} ·{" "}
                {recompute.engineFindingCount} eng / {recompute.committedFindingCount}{" "}
                committed · {recompute.eventsParsed} parsed
              </span>
            )}
          </div>

          {/* Story-ring tool nav */}
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-edge pt-5">
            {TOOLS.map((tool) => (
              <button
                key={tool.id}
                onClick={() => onActivate(tool.id)}
                className="group flex flex-col items-center gap-1.5"
                title={tool.hint}
              >
                <div
                  className="rt-story-ring"
                  data-active={activeTool === tool.id ? "true" : "false"}
                >
                  <div
                    className="flex flex-col items-center justify-center text-white"
                    style={{ width: 52, height: 52 }}
                  >
                    <span className="text-lg leading-none">{tool.glyph}</span>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-fg-2 group-hover:text-fg">
                  {tool.label}
                </span>
              </button>
            ))}

            <div className="mx-1 h-12 w-px bg-edge" />

            <button
              onClick={onExport}
              className="group flex flex-col items-center gap-1.5"
              title="Download verdict.json"
            >
              <div className="rt-story-ring" data-active="false">
                <div
                  className="flex items-center justify-center text-white"
                  style={{ width: 52, height: 52, background: "var(--text)" }}
                >
                  <span className="text-lg leading-none">↓</span>
                </div>
              </div>
              <span className="text-[11px] font-medium text-fg-2 group-hover:text-fg">
                Export
              </span>
            </button>

            <div className="ml-auto hidden text-xs text-fg-2 sm:block">
              <kbd className="rounded border border-edge bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-fg-2">
                ?
              </kbd>{" "}
              for help
            </div>
          </div>
        </div>
      </section>

      {/* MAIN GRID */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Findings (tool 1) */}
        <div className="lg:col-span-2">
          <Panel
            id="panel-findings"
            title="Findings"
            subtitle="Filter by severity, rule, or node"
            active={activeTool === "analyze"}
            right={
              <span>
                {findings.length} findings ·{" "}
                <kbd className="rounded border border-edge bg-surface-alt px-1 py-0.5 font-mono text-[10px] text-fg-2">
                  f
                </kbd>
              </span>
            }
          >
            <FindingsList
              findings={findings}
              activeNode={activeNode}
              focusSignal={focusSignal}
              onClearFocus={onClearFocus}
            />
          </Panel>
        </div>

        {/* Service graph (tool 6) */}
        <div>
          <Panel
            id="panel-graph"
            title="Service graph"
            subtitle="Interactive topology"
            active={activeTool === "graph"}
            right={
              <span>
                {side.nodes.length} nodes · {side.edges.length} edges
              </span>
            }
          >
            <ServiceGraph side={side} onSelectNode={onSelectNode} activeNode={activeNode} />
          </Panel>
        </div>

        {/* Edge CI (tool 3) */}
        <div className="lg:col-span-2">
          <Panel
            id="panel-drill"
            title="Edge metrics"
            subtitle="Click an edge to drill the bootstrap 95% CI"
            active={activeTool === "drill"}
            right={<span>bootstrap N=2000</span>}
          >
            <EdgeCIPanel side={side} edgeCIs={edgeCIs} />
          </Panel>
        </div>

        {/* Mini event log */}
        <div>
          <Panel
            title="Event stream"
            subtitle="Live slog2 tail"
            right={<span>{side.events.toLocaleString()} total</span>}
          >
            <MiniLog logText={flawedLog} key={flawedLog ? "log-loaded" : "no-log"} />
          </Panel>
        </div>

        {/* Compare (tool 2) */}
        <div className="lg:col-span-3">
          <Panel
            id="panel-compare"
            title="Compare"
            subtitle="Flawed vs fixed — the fix clears findings, SPOF stays"
            active={activeTool === "compare"}
            right={<span>{fixedSide.findings.length} fixed findings</span>}
          >
            <ComparePanel flawed={side} fixed={fixedSide} />
          </Panel>
        </div>

        {/* Replay (tool 4) */}
        <div className="lg:col-span-3">
          <Panel
            id="panel-replay"
            title="Replay"
            subtitle="Animate the flawed → fixed transition; scrub to any state"
            active={activeTool === "replay"}
          >
            <ReplayPanel flawed={side} fixed={fixedSide} />
          </Panel>
        </div>

        {/* Node metrics table */}
        <div className="lg:col-span-3">
          <Panel
            title="Node metrics"
            subtitle="Per-service p95 processing, in-degree, blocked counts"
            right={<span>{side.nodes.length} services</span>}
          >
            <NodeMetricsTable side={side} />
          </Panel>
        </div>

        {/* Agent panel */}
        <div className="lg:col-span-3">
          <Panel
            title="Agent"
            subtitle="Ask about the verdict — grounded in the committed JSON only"
            right={
              <span>
                {online ? "GLM-bound · 5s" : "offline · fallback"}
              </span>
            }
          >
            <AgentPanel verdict={verdict} online={online} key={verdict.source.sha256} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Node metrics table.
// ---------------------------------------------------------------------------

function NodeMetricsTable({ side }: { side: ReportSide }) {
  return (
    <div className="rt-card overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="rt-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>In-deg</th>
              <th>Out-deg</th>
              <th>p95 proc (ms)</th>
              <th>Messages</th>
              <th>Critical</th>
              <th>High blocked</th>
              <th>Low ratio</th>
            </tr>
          </thead>
          <tbody>
            {side.nodes.map((n) => (
              <tr key={n.name}>
                <td className="rt-mono font-medium text-fg">{n.name}</td>
                <td
                  className="rt-mono"
                  style={{ color: n.in_degree > 2 ? "var(--critical)" : "var(--text)" }}
                >
                  {n.in_degree}
                </td>
                <td className="rt-mono text-fg-2">{n.out_degree}</td>
                <td
                  className="rt-mono"
                  style={{ color: n.p95_processing_ms > 5 ? "var(--critical)" : "var(--text)" }}
                >
                  {n.p95_processing_ms.toFixed(3)}
                </td>
                <td className="rt-mono text-fg">{n.messages}</td>
                <td>
                  {n.critical ? (
                    <span className="rt-sev rt-sev-info">critical ◆</span>
                  ) : (
                    <span className="rt-sev rt-sev-neutral">no</span>
                  )}
                </td>
                <td
                  className="rt-mono"
                  style={{ color: n.high_blocked > 0 ? "var(--warning)" : "var(--text-secondary)" }}
                >
                  {n.high_blocked}
                </td>
                <td
                  className="rt-mono"
                  style={{ color: n.low_ratio > 0.4 ? "var(--warning)" : "var(--text-secondary)" }}
                >
                  {n.low_ratio.toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Footer — keymap legend + credit.
// ---------------------------------------------------------------------------

function KeymapFooter() {
  return (
    <footer className="rt-no-print mt-auto border-t border-edge bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg-2">
          <span className="font-semibold uppercase tracking-wider text-fg">
            Shortcuts
          </span>
          <Key k="f" desc="filter severity" />
          <Key k="c" desc="compare" />
          <Key k="r" desc="replay" />
          <Key k="g" desc="graph" />
          <Key k="e" desc="export" />
          <Key k="?" desc="help" />
          <Key k="←↑↓→" desc="traverse graph" />
          <span className="ml-auto flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-full"
              style={{ background: "var(--gradient)" }}
            />
            <span className="font-medium text-fg">RTArchitect</span>
            <span className="text-fg-3">·</span>
            <span>
              Built by <span className="font-medium text-fg">Ammar</span>
            </span>
            <span className="text-fg-3">·</span>
            <span>
              Agent powered by <span className="font-medium text-fg">Z.ai GLM</span>{" "}
              via <span className="font-medium text-fg">ZCode</span>
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}

function Key({ k, desc }: { k: string; desc: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <kbd className="rounded border border-edge bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-fg">
        {k}
      </kbd>
      <span className="text-fg-2">{desc}</span>
    </span>
  );
}

function FillerFooter() {
  return <KeymapFooter />;
}

function HelpOverlay({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="rt-card max-w-md p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <div className="rt-avatar" style={{ width: 32, height: 32 }}>RT</div>
          <h2 className="text-base font-semibold text-fg">RTArchitect help</h2>
        </div>
        <p className="text-sm text-fg-2">
          This console renders a deterministic QNX IPC architectural verdict.
          Every number is computed from a real <span className="rt-mono">slog2</span> capture by a 5-rule engine.
        </p>
        <ul className="mt-4 space-y-2 text-sm text-fg">
          <li className="flex gap-2">
            <span className="text-accent">▶</span>
            <span><strong>Analyze</strong> — the findings feed; filter by severity / rule / node.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-accent">⇄</span>
            <span><strong>Compare</strong> — flawed vs fixed side-by-side with the delta.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-accent">◆</span>
            <span><strong>Drill CI</strong> — click an edge to expand its bootstrap 95% CI + sparkline.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-accent">↻</span>
            <span><strong>Replay</strong> — animate the flawed→fixed transition; scrub to any state.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-accent">↓</span>
            <span><strong>Export</strong> — download verdict.json.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-accent">◇</span>
            <span><strong>Graph</strong> — hover a node to trace edges; click to jump to its findings.</span>
          </li>
        </ul>
        <p className="mt-4 text-xs text-fg-3">Press <kbd className="rounded border border-edge bg-surface-alt px-1.5 py-0.5 font-mono text-[10px]">?</kbd> to close.</p>
      </div>
    </div>
  );
}
