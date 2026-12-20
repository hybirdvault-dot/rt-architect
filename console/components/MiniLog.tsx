"use client";

// components/MiniLog.tsx
// A scrolling mini-log of recent RTARCH events — never leaves a panel blank.
// Streams a window of the most recent parsed events, newest at the bottom.
// Pause/resume control.

import { useEffect, useMemo, useRef, useState } from "react";
import { parseLog, type RTArchEvent } from "@/lib/engine";

export function MiniLog({
  logText,
  max = 40,
}: {
  logText: string | null;
  max?: number;
}) {
  const [window_, setWindow] = useState<RTArchEvent[]>([]);
  const [paused, setPaused] = useState(false);
  const idx = useRef(0);
  const events = useMemo(() => (logText ? parseLog(logText).events : []), [logText]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused || events.length === 0) return;
    const t = setInterval(() => {
      setWindow((prev) => {
        const batch = Math.min(3, events.length - idx.current);
        if (batch <= 0) return prev;
        const next = events.slice(idx.current, idx.current + batch);
        idx.current += batch;
        const merged = [...prev, ...next];
        return merged.length > max ? merged.slice(merged.length - max) : merged;
      });
    }, 120);
    return () => clearInterval(t);
  }, [paused, events, max]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [window_]);

  return (
    <div className="rt-card flex h-full flex-col p-0">
      <div className="flex items-center gap-2 border-b border-edge px-4 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-fg-2">
          Event stream
        </span>
        <span className="rt-mono text-[11px] font-medium text-fg">
          {window_.length}/{events.length}
        </span>
        <button
          className="rt-chip ml-auto"
          style={{ fontSize: 11, padding: "3px 10px" }}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? "▶ Resume" : "❚❚ Pause"}
        </button>
      </div>
      <div
        ref={scrollRef}
        className="max-h-44 flex-1 overflow-y-auto px-4 py-2 rt-mono text-[11px] leading-5"
        style={{ background: "#0e1116", color: "#e6edf3" }}
      >
        {window_.length === 0 ? (
          <div className="text-fg-3">awaiting events…</div>
        ) : (
          window_.map((ev, i) => <EventLine key={i} ev={ev} />)
        )}
      </div>
    </div>
  );
}

function EventLine({ ev }: { ev: RTArchEvent }) {
  const phaseColor =
    ev.phase === "SEND" ? "#5b8def" : ev.phase === "RECV" ? "#f5a623" : "#2ecc71";
  return (
    <div className="whitespace-nowrap">
      <span className="text-fg-3">
        {(ev.ts_ns / 1e6).toFixed(3).padStart(10)}{" "}
      </span>
      <span style={{ color: phaseColor }}>{ev.phase.padEnd(5)}</span>{" "}
      <span className="text-fg">{ev.src_name}</span>
      <span className="text-fg-3">-&gt;</span>
      <span className="text-fg">{ev.dst_name}</span>{" "}
      <span className="text-fg-3">{ev.msg_type}</span>{" "}
      <span style={{ color: "#f5a623" }}>p{ev.prio}</span>{" "}
      <span className="text-fg-3">
        t{ev.trace_id}/m{ev.msg_id}
      </span>
    </div>
  );
}
