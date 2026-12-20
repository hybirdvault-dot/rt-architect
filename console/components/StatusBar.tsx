"use client";

// components/StatusBar.tsx
// Sticky top header — Instagram-style: gradient wordmark, profile avatar,
// scenario chip, live clock, and recompute-verified badge. Never blank.

import { useEffect, useState } from "react";
import { shortSha } from "@/lib/data";

export function StatusBar({
  online,
  events,
  sha256,
  scenario,
  deadlineMs,
  recomputeAgree,
  recomputeReady,
}: {
  online: boolean;
  events: number | null;
  sha256: string | null;
  scenario: string | null;
  deadlineMs: number | null;
  recomputeAgree: boolean | null;
  recomputeReady: boolean;
}) {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const p = (n: number) => String(n).padStart(2, "0");
      setNow(`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <header
      className="rt-no-print sticky top-0 z-30 w-full border-b border-edge bg-surface/85 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-4">
        {/* Avatar + wordmark */}
        <div className="flex items-center gap-2.5">
          <div className="rt-story-ring" data-active="true">
            <div
              className="flex items-center justify-center font-bold text-white"
              style={{ width: 34, height: 34, fontSize: 13 }}
            >
              RT
            </div>
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-fg">
                rtarchitect
              </span>
              <span
                className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] text-white"
                style={{ background: "var(--gradient)" }}
                title="Verified build"
              >
                ✓
              </span>
            </div>
            <div className="text-[11px] text-fg-2">
              QNX IPC verdict · built by{" "}
              <span className="font-medium text-fg">Ammar</span>
            </div>
          </div>
        </div>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Status chips — hidden on small screens */}
        <div className="hidden items-center gap-2 text-xs md:flex">
          <span
            className="rt-sev"
            style={
              online
                ? { background: "rgba(46,204,113,0.10)", color: "var(--success)" }
                : { background: "rgba(237,73,86,0.10)", color: "var(--critical)" }
            }
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ background: online ? "var(--success)" : "var(--critical)" }}
            />
            {online ? "Live" : "Offline"}
          </span>

          {scenario && (
            <span className="rt-sev rt-sev-neutral">
              {scenario}
              {deadlineMs != null && (
                <span className="ml-1 rt-mono text-fg-2">
                  · {deadlineMs.toFixed(1)}ms
                </span>
              )}
            </span>
          )}

          {events != null && (
            <span className="rt-sev rt-sev-neutral">
              <span className="rt-mono font-semibold text-fg">
                {events.toLocaleString()}
              </span>{" "}
              events
            </span>
          )}

          {sha256 && (
            <span className="rt-sev rt-sev-neutral rt-mono">
              {shortSha(sha256)}
            </span>
          )}

          {recomputeReady && (
            <span
              className="rt-sev"
              style={
                recomputeAgree
                  ? { background: "rgba(46,204,113,0.10)", color: "var(--success)" }
                  : { background: "rgba(245,166,35,0.12)", color: "#b07300" }
              }
              title="Live TS engine recompute vs. committed verdict"
            >
              {recomputeAgree ? "Engine ✓" : "Engine △"}
            </span>
          )}
        </div>

        {/* Clock */}
        <div className="rt-mono hidden text-xs font-semibold text-fg-2 sm:block">
          {now || "--:--:--"}
        </div>
      </div>

      {/* Animated gradient underline */}
      <div className="rt-gradient-bar" />
    </header>
  );
}
