"use client";

// components/EdgeCIPanel.tsx
// TOOL 3 — Drill edge CI.
// Edge-metrics table with Instagram-style rows; clicking a row expands an
// inline detail card showing the bootstrap 95% CI as a bracketed range with a
// sparkline of the resample distribution + n=.

import { Fragment, useState } from "react";
import type { ReportSide, EdgeCIModel } from "@/lib/data";

export function EdgeCIPanel({
  side,
  edgeCIs,
}: {
  side: ReportSide;
  edgeCIs: Map<string, EdgeCIModel> | null;
}) {
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="flex h-full flex-col">
      <p className="mb-4 text-xs text-fg-2">
        Click an edge to drill the bootstrap 95% CI ·{" "}
        <span className="rt-mono font-medium text-fg">n</span>=samples ·{" "}
        <span className="rt-mono font-medium text-fg">CI</span>=[2.5%, 97.5%] of
        2000 resamples
      </p>

      <div className="rt-card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="rt-table">
            <thead>
              <tr>
                <th>Edge</th>
                <th>Msg</th>
                <th>N</th>
                <th>p95 Q (ms)</th>
                <th>p95 Proc (ms)</th>
                <th>p95 Tot (ms)</th>
                <th>CI [low, high]</th>
              </tr>
            </thead>
            <tbody>
              {side.edges.map((e) => {
                const ci = edgeCIs?.get(e.edge) ?? null;
                const isOpen = open === e.edge;
                return (
                  <Fragment key={e.edge}>
                    <tr
                      onClick={() => setOpen(isOpen ? null : e.edge)}
                      style={{ cursor: "pointer" }}
                    >
                      <td className="rt-mono font-medium text-fg">{e.edge}</td>
                      <td className="text-fg-2">{e.msg_type}</td>
                      <td className="rt-mono text-fg">{e.n}</td>
                      <td className="rt-mono text-fg">
                        {e.p95_queue_ms.toFixed(3)}
                      </td>
                      <td className="rt-mono text-fg">
                        {e.p95_processing_ms.toFixed(3)}
                      </td>
                      <td className="rt-mono text-fg">
                        {e.p95_total_ms.toFixed(3)}
                      </td>
                      <td className="rt-mono font-medium" style={{ color: "var(--success)" }}>
                        [{e.ci_ms[0].toFixed(2)}, {e.ci_ms[1].toFixed(2)}]
                      </td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={7} style={{ padding: 0, background: "var(--surface-alt)" }}>
                          <EdgeDetail edge={e.edge} ci={ci} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function EdgeDetail({
  edge,
  ci,
}: {
  edge: string;
  ci: EdgeCIModel | null;
}) {
  if (!ci) {
    return (
      <div className="px-5 py-4 text-xs text-fg-2">
        <span className="rt-mono font-medium text-fg">{edge}</span> — live
        resample not yet computed (committed CI shown above).
      </div>
    );
  }
  return (
    <div className="rt-bubble-in px-5 py-4 text-xs">
      <div className="mb-2 flex items-center gap-2">
        <span className="rt-mono font-semibold text-fg">{edge}</span>
        <span className="rt-sev rt-sev-neutral">bootstrap p95 queue_wait</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Point" value={`${ci.pointMs.toFixed(3)} ms`} />
        <Stat
          label="Committed CI"
          value={`[${ci.committedLowMs.toFixed(2)}, ${ci.committedHighMs.toFixed(2)}]`}
          tone="success"
        />
        <Stat
          label="Live CI"
          value={`[${ci.liveLowMs.toFixed(2)}, ${ci.liveHighMs.toFixed(2)}]`}
          tone="info"
        />
        <Stat label="Samples" value={`${ci.n} · 2000 resamples`} />
      </div>
      <div className="mt-3">
        <span className="text-fg-2">Distribution</span>
        <div className="mt-1 rt-mono text-fg" style={{ letterSpacing: 0, fontSize: 14, lineHeight: 1 }}>
          {ci.spark}
        </div>
        <p className="mt-1 text-[11px] text-fg-2">
          ▁ low-freq · █████ peak · ▁ low-freq · 16 bins over the resampled-p95
          distribution
        </p>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "success" | "info";
}) {
  const color =
    tone === "success"
      ? "var(--success)"
      : tone === "info"
        ? "var(--info)"
        : "var(--text)";
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-fg-2">{label}</div>
      <div className="rt-mono mt-0.5 font-semibold" style={{ color }}>
        {value}
      </div>
    </div>
  );
}
