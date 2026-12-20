"use client";

// components/ComparePanel.tsx
// TOOL 2 — Compare scenarios.
// Side-by-side flawed vs fixed as two Instagram-style cards. Findings that
// clear on the fix get a strike-through + "Cleared" tag; findings that
// persist (e.g. SPOF-001) get a "Persists" tag. Delta summary at top.

import { useMemo } from "react";
import { findingSignature, type Finding } from "@/lib/engine";
import { findingsFromSide, type ReportSide } from "@/lib/data";
import { SeverityTag } from "./primitives";

export function ComparePanel({
  flawed,
  fixed,
}: {
  flawed: ReportSide;
  fixed: ReportSide;
}) {
  const fFindings = useMemo(() => findingsFromSide(flawed), [flawed]);
  const xFindings = useMemo(() => findingsFromSide(fixed), [fixed]);

  const xSigs = useMemo(
    () => new Set(xFindings.map(findingSignature)),
    [xFindings],
  );
  const fSigs = useMemo(
    () => new Set(fFindings.map(findingSignature)),
    [fFindings],
  );

  const clearedCount = fFindings.filter((f) => !xSigs.has(findingSignature(f))).length;
  const stayedCount = fFindings.filter((f) => xSigs.has(findingSignature(f))).length;
  const deltaCrit =
    fFindings.filter((f) => f.severity === "critical").length -
    xFindings.filter((f) => f.severity === "critical").length;

  return (
    <div className="flex h-full flex-col">
      {/* Delta summary */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span
          className="rt-sev rt-sev-success"
          title={`${clearedCount} findings cleared by the fix`}
        >
          −{clearedCount} cleared
        </span>
        <span
          className="rt-sev rt-sev-warning"
          title={`${stayedCount} findings persist after the fix`}
        >
          {stayedCount} persist
        </span>
        <span
          className="rt-sev rt-sev-critical"
          title="Critical findings removed by the fix"
        >
          −{deltaCrit} critical
        </span>
        <span className="ml-auto text-xs text-fg-2">
          Splitting <span className="rt-mono font-medium text-fg">brake_controller</span>{" "}
          into two threads on two named channels.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Column
          title="Flawed"
          subtitle="Single thread, FIFO"
          tone="critical"
          findings={fFindings}
          staysOf={xSigs}
          side="flawed"
        />
        <Column
          title="Fixed"
          subtitle="Two threads, two channels"
          tone="success"
          findings={xFindings}
          staysOf={fSigs}
          side="fixed"
        />
      </div>
    </div>
  );
}

function Column({
  title,
  subtitle,
  tone,
  findings,
  staysOf,
  side,
}: {
  title: string;
  subtitle: string;
  tone: "critical" | "success";
  findings: Finding[];
  staysOf: Set<string>;
  side: "flawed" | "fixed";
}) {
  return (
    <div className="rt-card overflow-hidden p-0">
      <header className="flex items-center justify-between border-b border-edge px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{
                background: tone === "critical" ? "var(--critical)" : "var(--success)",
              }}
            />
            <h3 className="text-sm font-semibold text-fg">{title}</h3>
          </div>
          <p className="mt-0.5 text-[11px] text-fg-2">{subtitle}</p>
        </div>
        <span
          className="rt-mono text-xs font-semibold"
          style={{ color: tone === "critical" ? "var(--critical)" : "var(--success)" }}
        >
          {findings.length} findings
        </span>
      </header>

      <ul className="divide-y divide-edge">
        {findings.map((f) => {
          const persists = staysOf.has(findingSignature(f));
          const isSpof = f.rule_id === "SPOF-001";
          return (
            <li key={f.id} className="px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="rt-mono text-[11px] text-fg-2">{f.id}</span>
                <SeverityTag severity={f.severity} />
                <span className="rt-mono text-[11px] font-medium text-fg">
                  {f.rule_id}
                </span>
                <span className="ml-auto">
                  {side === "flawed" ? (
                    persists ? (
                      <span
                        className="rt-sev rt-sev-warning"
                        title="This finding also appears in the fixed log"
                      >
                        Persists
                      </span>
                    ) : (
                      <span
                        className="rt-sev rt-sev-success"
                        title="This finding does not appear in the fixed log"
                      >
                        Cleared
                      </span>
                    )
                  ) : isSpof ? (
                    <span className="rt-sev rt-sev-warning" title="SPOF stays — needs redundancy">
                      Stays
                    </span>
                  ) : null}
                </span>
              </div>
              <p
                className="mt-1.5 text-[13px] leading-snug"
                style={
                  side === "flawed" && !persists
                    ? { color: "var(--text-tertiary)", textDecoration: "line-through" }
                    : { color: "var(--text)" }
                }
              >
                {f.title}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
