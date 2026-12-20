"use client";

// components/ReplayPanel.tsx
// TOOL 4 — Flawed → fixed replay.
// A play button animates the flawed verdict clearing the findings the fix
// resolves, one by one with an erase animation, ending at the fixed verdict
// with SPOF-001 highlighted as "stays". A scrubber lets the user drag back.

import { useEffect, useMemo, useRef, useState } from "react";
import { findingSignature } from "@/lib/engine";
import { findingsFromSide, type ReportSide } from "@/lib/data";
import { SeverityTag } from "./primitives";

const TIMELINE_MS = 3000;
const ERASE_INTERVAL_MS = 400;
const SETTLE_DELAY_MS = 600;

export function ReplayPanel({
  flawed,
  fixed,
}: {
  flawed: ReportSide;
  fixed: ReportSide;
}) {
  const fFindings = useMemo(() => findingsFromSide(flawed), [flawed]);
  const xSigs = useMemo(
    () => new Set(findingsFromSide(fixed).map(findingSignature)),
    [fixed],
  );

  const clearPlan = useMemo(() => {
    const clearing = fFindings.filter((f) => !xSigs.has(findingSignature(f)));
    return clearing.map((f, i) => ({
      finding: f,
      clearAt: SETTLE_DELAY_MS + i * ERASE_INTERVAL_MS,
    }));
  }, [fFindings, xSigs]);

  const lastClearAt =
    clearPlan.length > 0
      ? clearPlan[clearPlan.length - 1].clearAt
      : SETTLE_DELAY_MS;
  const settleAt = lastClearAt + ERASE_INTERVAL_MS;

  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (!playing) return;
    startRef.current = performance.now() - t;
    const tick = (now: number) => {
      const nt = Math.min(TIMELINE_MS, now - startRef.current);
      setT(nt);
      if (nt < TIMELINE_MS) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setPlaying(false);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const reset = () => {
    setPlaying(false);
    setT(0);
  };

  const clearedSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of clearPlan) if (t >= c.clearAt) s.add(c.finding.id);
    return s;
  }, [clearPlan, t]);

  const spofGlowing = t >= settleAt;
  const finalCount = fFindings.length - clearPlan.length;

  return (
    <div className="flex h-full flex-col">
      {/* Control row */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          className="rt-btn-primary"
          onClick={() => {
            if (t >= TIMELINE_MS) setT(0);
            setPlaying((p) => !p);
          }}
        >
          {playing ? "❚❚ Pause" : "▶ Replay"}
        </button>
        <button className="rt-btn-ghost" onClick={reset}>
          ↻ Reset
        </button>
        <span className="text-xs text-fg-2">
          <span className="rt-mono font-semibold text-fg">{fFindings.length}</span>
          {" → "}
          <span className="rt-mono font-semibold text-fg">{finalCount}</span>{" "}
          findings · <span className="rt-mono font-semibold text-fg">{clearPlan.length}</span>{" "}
          cleared
        </span>
        <span className="ml-auto rt-mono text-xs font-semibold text-accent">
          t={(t / 1000).toFixed(2)}s / {(TIMELINE_MS / 1000).toFixed(1)}s
        </span>
      </div>

      {/* Scrubber */}
      <div className="mb-4">
        <input
          type="range"
          min={0}
          max={TIMELINE_MS}
          step={10}
          value={t}
          onChange={(e) => {
            setPlaying(false);
            setT(Number(e.target.value));
          }}
          className="w-full"
          style={{ accentColor: "var(--accent)" }}
          aria-label="replay scrubber"
        />
        <p className="mt-1 text-[11px] text-fg-2">
          Drag to scrub the flawed → fixed transition
        </p>
      </div>

      {/* Animated list */}
      <div className="space-y-2">
        {fFindings.map((f) => {
          const isCleared = clearedSet.has(f.id);
          const isSpof = f.rule_id === "SPOF-001";
          const plan = clearPlan.find((c) => c.finding.id === f.id);
          const erasing =
            plan !== undefined && t >= plan.clearAt && t < plan.clearAt + 400;
          return (
            <div
              key={f.id}
              className={
                "rt-card p-3 transition-all duration-300 " +
                (erasing ? "rt-erase " : "") +
                (isSpof && spofGlowing ? "ring-2 " : "")
              }
              style={{
                opacity: isCleared ? 0.45 : 1,
                ...(isSpof && spofGlowing
                  ? {
                      boxShadow: "0 0 0 2px var(--warning), 0 4px 12px rgba(245,166,35,0.18)",
                      borderColor: "var(--warning)",
                    }
                  : {}),
              }}
            >
              <div className="flex items-center gap-2">
                <span className="rt-mono text-[11px] text-fg-2">{f.id}</span>
                <SeverityTag severity={f.severity} />
                <span className="rt-mono text-[11px] font-medium text-fg">
                  {f.rule_id}
                </span>
                {f.node && (
                  <span className="text-[11px] text-fg-2">· {f.node}</span>
                )}
                <span className="ml-auto">
                  {isCleared ? (
                    <span className="rt-sev rt-sev-success">Cleared</span>
                  ) : isSpof && spofGlowing ? (
                    <span className="rt-sev rt-sev-warning">Stays</span>
                  ) : null}
                </span>
              </div>
              <p
                className="mt-1.5 text-[13px] leading-snug"
                style={{
                  color: isCleared ? "var(--text-tertiary)" : "var(--text)",
                  textDecoration: isCleared ? "line-through" : "none",
                }}
              >
                {f.title}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
