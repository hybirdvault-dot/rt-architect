"use client";

// components/useRtarchData.ts
// Single data hook for the whole console. Fetches report.json + both raw logs
// at runtime, runs the deterministic engine recompute against the flawed log,
// and computes live bootstrap CIs. Holds the master "current verdict" (flawed
// by default) plus the fixed side for compare/replay.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchReport,
  fetchText,
  recomputeAgainst,
  computeEdgeCIs,
  buildVerdict,
  scenarioFromReport,
  FLAWED_LOG_URL,
  FIXED_LOG_URL,
  type Report,
  type RecomputeResult,
  type EdgeCIModel,
  type Verdict,
} from "@/lib/data";

export type DataPhase = "boot" | "ready" | "error";

export interface RtarchData {
  phase: DataPhase;
  report: Report | null;
  flawedLog: string | null;
  fixedLog: string | null;
  recompute: RecomputeResult | null;
  edgeCIs: Map<string, EdgeCIModel> | null;
  verdict: Verdict | null; // current (flawed) verdict — primary export/agent source
  fixedVerdict: Verdict | null;
  error: string | null;
  online: boolean;
  usedFallback: boolean;
  retry: () => void;
}

const MIN_BOOT_MS = 1100; // keep the boot sequence visible even on instant fetch

export function useRtarchData(): RtarchData {
  const [phase, setPhase] = useState<DataPhase>("boot");
  const [report, setReport] = useState<Report | null>(null);
  const [flawedLog, setFlawedLog] = useState<string | null>(null);
  const [fixedLog, setFixedLog] = useState<string | null>(null);
  const [recompute, setRecompute] = useState<RecomputeResult | null>(null);
  const [edgeCIs, setEdgeCIs] = useState<Map<string, EdgeCIModel> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [online, setOnline] = useState<boolean>(true);
  const bootStart = useRef<number>(0);
  const attempt = useRef(0);

  // Track online state.
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const load = useCallback(async () => {
    attempt.current += 1;
    const myAttempt = attempt.current;
    bootStart.current = Date.now();
    setPhase("boot");
    setError(null);
    setUsedFallback(false);

    try {
      const report = await fetchReport();
      // Guard against a stale attempt winning.
      if (myAttempt !== attempt.current) return;

      // Fetch both raw logs in parallel (for recompute + compare + replay).
      const [flawed, fixed] = await Promise.all([
        fetchText(FLAWED_LOG_URL).catch(() => null),
        fetchText(FIXED_LOG_URL).catch(() => null),
      ]);
      if (myAttempt !== attempt.current) return;

      setReport(report);
      setFlawedLog(flawed);
      setFixedLog(fixed);

      // Recompute findings from the raw flawed log + bootstrap CIs.
      // These are CPU-bound; run them after state is set so the boot screen
      // can paint, then defer the heavy work to a macrotask.
      const scenario = scenarioFromReport(report);
      setTimeout(() => {
        if (myAttempt !== attempt.current) return;
        if (flawed) {
          try {
            setRecompute(recomputeAgainst(flawed, report.flawed, scenario));
            setEdgeCIs(computeEdgeCIs(flawed, report.flawed, scenario));
          } catch {
            // Non-fatal: the committed report is still authoritative.
            setRecompute(null);
            setEdgeCIs(null);
          }
        }
      }, 0);

      // Hold the boot sequence for the minimum duration for the aesthetic.
      const elapsed = Date.now() - bootStart.current;
      const wait = Math.max(0, MIN_BOOT_MS - elapsed);
      setTimeout(() => {
        if (myAttempt !== attempt.current) return;
        setPhase("ready");
      }, wait);
    } catch (e) {
      if (myAttempt !== attempt.current) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setUsedFallback(true);
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    // Legitimate data-loading effect: kick off the async fetch on mount. The
    // setState calls happen after awaits inside `load`, not synchronously here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const retry = useCallback(() => {
    void load();
  }, [load]);

  const verdict = useMemo(
    () => (report ? buildVerdict(report, report.flawed) : null),
    [report],
  );
  const fixedVerdict = useMemo(
    () => (report ? buildVerdict(report, report.fixed) : null),
    [report],
  );

  return {
    phase,
    report,
    flawedLog,
    fixedLog,
    recompute,
    edgeCIs,
    verdict,
    fixedVerdict,
    error,
    online,
    usedFallback,
    retry,
  };
}
