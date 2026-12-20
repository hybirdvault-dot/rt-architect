// app/api/agent/route.ts
// RTArchitect analysis agent — serverless route wrapping the Z.ai GLM SDK.
//
// The agent EXPLAINS the deterministic verdict; it never replaces it. Every
// answer is grounded in the committed verdict JSON passed in the request body.
// A hard 5-second bound + try/catch guarantees a deterministic fallback
// template whenever the SDK is slow, offline, or throws.

import { NextRequest, NextResponse } from "next/server";
import type { Verdict } from "@/lib/data";

// NOTE: route segment config (runtime / dynamic) is intentionally omitted —
// `nextConfig.cacheComponents` forbids it. POST handlers are inherently
// dynamic, and the nodejs runtime is the default, so the agent still runs
// per-request without caching.

const SYSTEM_PROMPT =
  "You are RTArchitect's analysis agent. You are given a deterministic " +
  "architectural verdict (JSON) produced from a real QNX slog2 capture. " +
  "Answer the user's question about it. NEVER invent numbers — only " +
  "reference values present in the provided verdict JSON. If asked about " +
  "something not in the verdict, say so. Keep answers under 120 words.";

const TIMEOUT_MS = 5000;

interface AgentBody {
  question: string;
  verdict: Verdict;
}

interface AgentResponse {
  content: string;
  source: "glm" | "fallback";
  elapsed_ms: number;
}

/** Deterministic fallback: a terse severity-grouped summary of the verdict. */
function fallbackSummary(verdict: Verdict, question: string): string {
  if (!verdict || !verdict.findings || verdict.findings.length === 0) {
    return "Deterministic summary: the verdict reports zero architectural problems for this capture.";
  }
  const crit = verdict.findings.filter((f) => f.severity === "critical");
  const warn = verdict.findings.filter((f) => f.severity === "warning");
  const lines: string[] = ["Deterministic summary:"];
  if (crit.length) {
    lines.push(
      `CRITICAL (${crit.length}): ` +
        crit.map((f) => `${f.rule_id}@${f.node ?? "?"}`).join(", "),
    );
  }
  if (warn.length) {
    lines.push(
      `WARNING (${warn.length}): ` +
        warn.map((f) => `${f.rule_id}@${f.node ?? "?"}`).join(", "),
    );
  }
  lines.push(
    `scenario=${verdict.scenario} deadline=${verdict.deadline_ms}ms events=${verdict.events_count} (live agent unavailable for "${question.slice(0, 40)}")`,
  );
  return lines.join(" ");
}

/** Race the GLM completion against a hard timeout. */
async function glmAnswer(question: string, verdictJson: string): Promise<string> {
  const ZAI = (await import("z-ai-web-dev-sdk")).default;
  const zai = await ZAI.create();
  const completion = await zai.chat.completions.create({
    messages: [
      { role: "assistant", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `VERDICT JSON:\n${verdictJson}\n\nQUESTION:\n${question}`,
      },
    ],
    thinking: { type: "disabled" },
  });
  const text = completion?.choices?.[0]?.message?.content;
  if (!text || typeof text !== "string") {
    throw new Error("GLM returned no content");
  }
  return text.trim();
}

export async function POST(req: NextRequest): Promise<NextResponse<AgentResponse>> {
  const t0 = Date.now();
  let body: AgentBody;
  try {
    body = (await req.json()) as AgentBody;
  } catch {
    return NextResponse.json(
      {
        content: "Deterministic summary: malformed request body.",
        source: "fallback" as const,
        elapsed_ms: Date.now() - t0,
      },
      { status: 400 },
    );
  }

  const question = (body?.question ?? "").toString().trim();
  const verdict = body?.verdict;
  if (!question) {
    return NextResponse.json(
      {
        content: "Deterministic summary: no question provided.",
        source: "fallback" as const,
        elapsed_ms: Date.now() - t0,
      },
      { status: 400 },
    );
  }
  if (!verdict) {
    return NextResponse.json(
      {
        content: "Deterministic summary: no verdict provided.",
        source: "fallback" as const,
        elapsed_ms: Date.now() - t0,
      },
      { status: 400 },
    );
  }

  // Trim the verdict JSON before sending — keep only fields the model needs.
  const slimVerdict = {
    scenario: verdict.scenario,
    deadline_ms: verdict.deadline_ms,
    critical_path: verdict.critical_path,
    source: verdict.source,
    events_count: verdict.events_count,
    findings: verdict.findings,
    node_metrics: verdict.node_metrics,
    edge_metrics: verdict.edge_metrics,
  };
  const verdictJson = JSON.stringify(slimVerdict);

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("GLM timeout")), TIMEOUT_MS),
  );

  try {
    const text = await Promise.race([
      glmAnswer(question, verdictJson),
      timeout,
    ]);
    return NextResponse.json({
      content: text,
      source: "glm",
      elapsed_ms: Date.now() - t0,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        content: fallbackSummary(verdict, question),
        source: "fallback",
        elapsed_ms: Date.now() - t0,
        // surfaced via the response but not typed into AgentResponse for the
        // client; helps debugging without breaking the contract
        ...(process.env.NODE_ENV !== "production"
          ? { _reason: msg }
          : {}),
      } as AgentResponse & { _reason?: string },
      { status: 200 },
    );
  }
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    ok: true,
    route: "/api/agent",
    method: "POST",
    body: "{ question: string, verdict: Verdict }",
    note: "GLM-backed analysis agent with 5s bound + deterministic fallback.",
  });
}
