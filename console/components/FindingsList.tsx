"use client";

// components/FindingsList.tsx
// TOOL 1 — Findings feed.
// Renders each finding (F-001 …) as an Instagram-post-style card with severity
// pill, rule chip, node mention, and expandable evidence. Filters by severity,
// rule, node. Keyboard `f` cycles severity. Empty / no-results states handled.

import { useEffect, useMemo, useState } from "react";
import type { Finding } from "@/lib/engine";
import { Chip, SeverityTag } from "./primitives";

type SevFilter = "all" | "critical" | "warning" | "info";
const SEV_CYCLE: SevFilter[] = ["all", "critical", "warning", "info"];

export function FindingsList({
  findings,
  activeNode,
  focusSignal,
  onClearFocus,
}: {
  findings: Finding[];
  activeNode: string | null; // set when the graph clicks a node
  focusSignal: number; // bump to scroll to the active node's first finding
  onClearFocus: () => void;
}) {
  const [sev, setSev] = useState<SevFilter>("all");
  const [rule, setRule] = useState<string>("ALL");
  const [node, setNode] = useState<string>("ALL");
  const [expanded, setExpanded] = useState<string | null>(null);

  const rules = useMemo(
    () => ["ALL", ...Array.from(new Set(findings.map((f) => f.rule_id))).sort()],
    [findings],
  );
  const nodes = useMemo(
    () => ["ALL", ...Array.from(new Set(findings.map((f) => f.node ?? "-"))).sort()],
    [findings],
  );

  // Keyboard: `f` cycles severity.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        return;
      if (e.key === "f" || e.key === "F") {
        setSev((s) => SEV_CYCLE[(SEV_CYCLE.indexOf(s) + 1) % SEV_CYCLE.length]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matches = useMemo(() => {
    return findings.filter((f) => {
      if (sev !== "all" && f.severity !== sev) return false;
      if (rule !== "ALL" && f.rule_id !== rule) return false;
      if (node !== "ALL" && (f.node ?? "-") !== node) return false;
      return true;
    });
  }, [findings, sev, rule, node]);

  // Scroll to the first finding of the active node when focused.
  useEffect(() => {
    if (!activeNode) return;
    const first = findings.find((f) => f.node === activeNode);
    if (!first) return;
    const el = document.getElementById(`finding-${first.id}`);
    if (el) {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [activeNode, focusSignal, findings]);

  return (
    <div className="flex h-full flex-col">
      {/* Filter bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Chip active={sev === "all"} onClick={() => setSev("all")}>
          All
        </Chip>
        <Chip active={sev === "critical"} onClick={() => setSev("critical")}>
          Critical
        </Chip>
        <Chip active={sev === "warning"} onClick={() => setSev("warning")}>
          Warning
        </Chip>
        <Chip active={sev === "info"} onClick={() => setSev("info")}>
          Info
        </Chip>

        <div className="mx-1 h-5 w-px bg-edge" />

        <select
          className="rt-input rt-mono"
          style={{ fontSize: 12, padding: "6px 10px", width: "auto" }}
          value={rule}
          onChange={(e) => setRule(e.target.value)}
        >
          {rules.map((r) => (
            <option key={r} value={r}>
              {r === "ALL" ? "All rules" : r}
            </option>
          ))}
        </select>

        <select
          className="rt-input rt-mono"
          style={{ fontSize: 12, padding: "6px 10px", width: "auto" }}
          value={node}
          onChange={(e) => setNode(e.target.value)}
        >
          {nodes.map((n) => (
            <option key={n} value={n}>
              {n === "ALL" ? "All nodes" : n}
            </option>
          ))}
        </select>

        <span className="ml-auto text-xs text-fg-2">
          <span className="rt-mono font-semibold text-fg">{matches.length}</span>
          {" / "}
          {findings.length} · press{" "}
          <kbd className="rounded border border-edge bg-surface-alt px-1.5 py-0.5 font-mono text-[10px] text-fg-2">
            f
          </kbd>
        </span>
      </div>

      {/* Feed */}
      <div className="flex-1 space-y-3">
        {findings.length === 0 ? (
          <div className="rt-card p-6 text-center">
            <div
              className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full"
              style={{ background: "rgba(46,204,113,0.10)" }}
            >
              <span style={{ color: "var(--success)", fontSize: 22 }}>✓</span>
            </div>
            <p className="text-sm font-medium text-fg">No findings</p>
            <p className="mt-1 text-xs text-fg-2">
              The deterministic engine reported zero architectural problems for
              this capture.
            </p>
          </div>
        ) : matches.length === 0 ? (
          <div className="rt-card p-6 text-center">
            <p className="text-sm font-medium text-fg">No matches</p>
            <p className="mt-1 text-xs text-fg-2">
              No findings match the current filters.
            </p>
            <button
              className="rt-btn-ghost mt-3"
              onClick={() => {
                setSev("all");
                setRule("ALL");
                setNode("ALL");
                onClearFocus();
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          matches.map((f, idx) => {
            const isOpen = expanded === f.id;
            return (
              <article
                key={f.id}
                id={`finding-${f.id}`}
                className="rt-card rt-card-hover rt-reveal cursor-pointer overflow-hidden p-0"
                style={{ animationDelay: `${Math.min(idx * 40, 320)}ms` }}
                onClick={() => setExpanded(isOpen ? null : f.id)}
                role="button"
                tabIndex={0}
              >
                {/* Card header (IG-post style: avatar + id + meta) */}
                <header className="flex items-center gap-3 px-4 pt-4">
                  <div
                    className="rt-story-ring"
                    data-active={isOpen ? "true" : "false"}
                  >
                    <div
                      className="flex items-center justify-center text-[11px] font-bold text-white"
                      style={{
                        width: 32,
                        height: 32,
                        background:
                          f.severity === "critical"
                            ? "var(--critical)"
                            : f.severity === "warning"
                              ? "var(--warning)"
                              : "var(--info)",
                      }}
                    >
                      {f.id.replace("F-", "")}
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rt-mono text-[13px] font-semibold text-fg">
                        {f.rule_id}
                      </span>
                      <SeverityTag severity={f.severity} />
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-fg-2">
                      {f.node ? (
                        <>
                          on{" "}
                          <span className="font-medium text-fg">{f.node}</span>
                          {f.edge ? <span className="rt-mono"> · {f.edge}</span> : null}
                        </>
                      ) : (
                        "global scope"
                      )}
                    </div>
                  </div>
                  <span
                    className="text-[18px] leading-none text-fg-3 transition-transform"
                    style={{ transform: isOpen ? "rotate(180deg)" : "none" }}
                  >
                    ⌄
                  </span>
                </header>

                {/* Title (post body) */}
                <div className="px-4 py-3">
                  <p className="text-[14px] leading-snug text-fg">
                    {shortTitle(f.title)}
                  </p>
                </div>

                {/* Expandable evidence (post detail) */}
                {isOpen && (
                  <div className="rt-bubble-in border-t border-edge bg-surface-alt px-4 py-3 text-xs">
                    <div className="mb-2">
                      <span className="text-fg-2">Condition</span>
                      <p className="mt-0.5 text-fg">{f.condition}</p>
                    </div>
                    {Object.keys(f.observed).length > 0 && (
                      <div className="mb-2">
                        <span className="text-fg-2">Observed</span>
                        <ul className="mt-1 space-y-0.5 rt-mono text-[11px] text-fg">
                          {Object.entries(f.observed).map(([k, v]) => (
                            <li key={k} className="flex justify-between gap-2">
                              <span className="text-fg-2">{k}</span>
                              <span className="font-semibold">{String(v)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {Object.keys(f.thresholds).length > 0 && (
                      <div className="mb-2">
                        <span className="text-fg-2">Thresholds</span>
                        <ul className="mt-1 space-y-0.5 rt-mono text-[11px] text-fg">
                          {Object.entries(f.thresholds).map(([k, v]) => (
                            <li key={k} className="flex justify-between gap-2">
                              <span className="text-fg-2">{k}</span>
                              <span className="font-semibold">{String(v)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {f.evidence.length > 0 && (
                      <div className="mb-2">
                        <span className="text-fg-2">Evidence</span>
                        <ul className="mt-1 space-y-1">
                          {f.evidence.map((ev, i) => (
                            <li
                              key={i}
                              className="rt-mono text-[11px] leading-relaxed text-fg"
                            >
                              <span className="mr-1.5 text-fg-3">·</span>
                              {ev}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div>
                      <span className="text-fg-2">Recommendation</span>
                      <p className="mt-0.5 text-fg">{f.recommendation}</p>
                    </div>
                  </div>
                )}

                {/* Card footer (IG-post engagement bar) */}
                <footer className="flex items-center justify-between border-t border-edge px-4 py-2.5 text-[11px] text-fg-2">
                  <span className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{
                        background:
                          f.severity === "critical"
                            ? "var(--critical)"
                            : f.severity === "warning"
                              ? "var(--warning)"
                              : "var(--info)",
                      }}
                    />
                    {f.severity}
                  </span>
                  <span className="rt-mono">{f.id}</span>
                </footer>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}

function shortTitle(title: string): string {
  return title.replace(/\.$/, "");
}
