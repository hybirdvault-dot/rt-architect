"use client";

// components/AgentPanel.tsx
// DM-style chat panel — Instagram Direct aesthetic. User messages right-aligned
// in IG-blue bubbles, agent responses left-aligned in soft gray bubbles with a
// GLM/Fallback source badge + elapsed ms. Suggestion chips above the input.
// Offline or error → deterministic fallback. Powered by Z.ai GLM via ZCode.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Verdict } from "@/lib/data";

interface Line {
  who: "user" | "agent";
  text: string;
  source?: "glm" | "fallback";
  elapsedMs?: number;
}

const SUGGESTIONS = [
  "What is the worst finding?",
  "Why is brake_controller critical?",
  "Summarize the queue-wait problems",
  "Which node is the bottleneck?",
];

export function AgentPanel({
  verdict,
  online,
}: {
  verdict: Verdict | null;
  online: boolean;
}) {
  const [lines, setLines] = useState<Line[]>([
    {
      who: "agent",
      text:
        "Hi, I'm the RTArchitect agent. I've loaded the deterministic verdict (" +
        (verdict?.findings.length ?? 0) +
        " findings). Ask me about any finding, edge, or node — answers are grounded in the committed verdict JSON only.",
      source: "fallback",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<Record<number, number>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const lineId = useRef(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, revealed]);

  const ask = useCallback(
    async (question: string) => {
      if (!question.trim() || busy || !verdict) return;
      const uid = ++lineId.current;
      setLines((l) => [...l, { who: "user", text: question }]);
      setInput("");
      setBusy(true);

      if (!online) {
        const aid = ++lineId.current;
        const txt = offlineFallback(verdict, question);
        setLines((l) => [
          ...l,
          { who: "agent", text: txt, source: "fallback", elapsedMs: 0 },
        ]);
        setRevealed((r) => ({ ...r, [aid]: 0 }));
        typewriter(aid, txt, setRevealed);
        setBusy(false);
        return;
      }

      try {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, verdict }),
        });
        const data = (await res.json()) as {
          content: string;
          source: "glm" | "fallback";
          elapsed_ms: number;
        };
        const aid = ++lineId.current;
        setLines((l) => [
          ...l,
          {
            who: "agent",
            text: data.content,
            source: data.source,
            elapsedMs: data.elapsed_ms,
          },
        ]);
        setRevealed((r) => ({ ...r, [aid]: 0 }));
        typewriter(aid, data.content, setRevealed);
      } catch {
        const aid = ++lineId.current;
        const txt = offlineFallback(verdict, question);
        setLines((l) => [
          ...l,
          { who: "agent", text: txt, source: "fallback", elapsedMs: 0 },
        ]);
        setRevealed((r) => ({ ...r, [aid]: 0 }));
        typewriter(aid, txt, setRevealed);
      } finally {
        setBusy(false);
      }
      void uid;
    },
    [busy, verdict, online],
  );

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-edge px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full text-white"
            style={{ background: "var(--gradient)" }}
          >
            <span className="text-[11px] font-bold">RT</span>
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
              RTArchitect agent
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ background: "var(--gradient)" }}
                title="Powered by Z.ai GLM via ZCode"
              />
            </div>
            <div className="text-[11px] text-fg-2">
              {online ? (
                <>
                  <span
                    className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
                    style={{ background: "var(--success)" }}
                  />
                  online · GLM via ZCode
                </>
              ) : (
                <>
                  <span
                    className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
                    style={{ background: "var(--warning)" }}
                  />
                  offline · deterministic fallback
                </>
              )}
              {" · "}5s bound
            </div>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className="flex-1 space-y-2.5 overflow-y-auto p-4"
        style={{ minHeight: 180, maxHeight: 320 }}
      >
        {lines.map((l, i) => {
          if (l.who === "user") {
            return (
              <div key={i} className="flex justify-end rt-bubble-in">
                <div
                  className="max-w-[80%] rounded-2xl rounded-tr-sm px-3.5 py-2 text-[13px] text-white"
                  style={{ background: "var(--accent)" }}
                >
                  {l.text}
                </div>
              </div>
            );
          }
          const visibleText = l.text.slice(0, revealed[i] ?? l.text.length);
          const isTyping = (revealed[i] ?? l.text.length) < l.text.length;
          return (
            <div key={i} className="flex justify-start rt-bubble-in">
              <div className="max-w-[88%]">
                <div className="mb-0.5 flex items-center gap-1.5">
                  {l.source === "glm" ? (
                    <span className="rt-sev rt-sev-info">GLM</span>
                  ) : (
                    <span className="rt-sev rt-sev-warning">Fallback</span>
                  )}
                  {l.elapsedMs != null && l.elapsedMs > 0 && (
                    <span className="rt-mono text-[10px] text-fg-3">
                      {l.elapsedMs}ms
                    </span>
                  )}
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-surface-alt px-3.5 py-2 text-[13px] leading-relaxed text-fg">
                  {visibleText}
                  {isTyping && (
                    <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-fg-2 align-middle" />
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-tl-sm bg-surface-alt px-3.5 py-2.5">
              <div className="flex gap-1">
                <span className="rt-dot" style={{ width: 6, height: 6 }} />
                <span className="rt-dot" style={{ width: 6, height: 6 }} />
                <span className="rt-dot" style={{ width: 6, height: 6 }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Suggestions */}
      <div className="flex flex-wrap gap-1.5 px-4 pt-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="rt-chip"
            style={{ fontSize: 12, padding: "4px 10px" }}
            onClick={() => void ask(s)}
            disabled={busy || !verdict}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        className="flex items-center gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <input
          className="rt-input"
          style={{ fontSize: 13 }}
          placeholder={verdict ? "Ask about the verdict…" : "No verdict loaded"}
          value={input}
          disabled={!verdict || busy}
          onChange={(e) => setInput(e.target.value)}
          aria-label="ask the rtarchitect agent"
        />
        <button
          type="submit"
          className="rt-btn-primary"
          disabled={!verdict || busy || !input.trim()}
        >
          {busy ? "…" : "Send"}
        </button>
      </form>
    </div>
  );
}

function typewriter(
  id: number,
  text: string,
  setRevealed: React.Dispatch<React.SetStateAction<Record<number, number>>>,
) {
  const words = text.split(" ");
  let i = 0;
  const step = () => {
    i += 1;
    const upto = words.slice(0, i).join(" ");
    setRevealed((r) => ({ ...r, [id]: upto.length }));
    if (i < words.length) {
      setTimeout(step, 35);
    } else {
      setRevealed((r) => ({ ...r, [id]: text.length }));
    }
  };
  setTimeout(step, 60);
}

function offlineFallback(verdict: Verdict, question: string): string {
  const crit = verdict.findings.filter((f) => f.severity === "critical");
  const warn = verdict.findings.filter((f) => f.severity === "warning");
  return (
    "Deterministic summary (offline): " +
    `${crit.length} critical, ${warn.length} warning on ${verdict.scenario} ` +
    `(deadline ${verdict.deadline_ms}ms). ` +
    `Critical: ${crit.map((f) => `${f.rule_id}@${f.node}`).join(", ") || "none"}. ` +
    `Question "${question.slice(0, 30)}" requires the live agent (unavailable).`
  );
}
