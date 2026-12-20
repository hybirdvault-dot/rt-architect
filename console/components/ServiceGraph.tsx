"use client";

// components/ServiceGraph.tsx
// TOOL 6 — Interactive service graph.
// Renders the directed service graph as an SVG: nodes are monospace boxes,
// edges are arrows labelled with p95 queue_wait. Hover highlights in/out
// edges + shows a tooltip (p95 processing, msg_count, critical). Click a node
// to scroll the findings list to that node. Arrow keys traverse nodes.

import { useCallback, useMemo, useRef, useState } from "react";
import type { ReportSide } from "@/lib/data";

interface LayoutNode {
  name: string;
  x: number;
  y: number;
  layer: number;
}

const NODE_W = 150;
const NODE_H = 38;
const X_GAP = 230;
const Y_GAP = 64;
const MARGIN = 30;

export function ServiceGraph({
  side,
  onSelectNode,
  activeNode,
}: {
  side: ReportSide;
  onSelectNode: (node: string) => void;
  activeNode: string | null;
}) {
  const nodes = side.nodes;
  const edges = side.edges;
  const findingNodes = useMemo(
    () => new Set(side.findings.map((f) => f.node).filter(Boolean) as string[]),
    [side.findings],
  );
  const nodeByName = useMemo(() => {
    const m = new Map<string, (typeof nodes)[number]>();
    for (const n of nodes) m.set(n.name, n);
    return m;
  }, [nodes]);

  // Layered layout (longest-path from sources).
  const layout = useMemo<LayoutNode[]>(() => {
    const adj = new Map<string, string[]>();
    const indeg = new Map<string, number>();
    for (const n of nodes) {
      adj.set(n.name, []);
      indeg.set(n.name, 0);
    }
    for (const e of edges) {
      adj.get(e.src)?.push(e.dst);
      indeg.set(e.dst, (indeg.get(e.dst) ?? 0) + 1);
    }
    // longest path layering
    const layer = new Map<string, number>();
    const queue: string[] = [];
    for (const n of nodes) if ((indeg.get(n.name) ?? 0) === 0) {
      layer.set(n.name, 0);
      queue.push(n.name);
    }
    // Kahn-ish but track depth
    const remaining = new Map(indeg);
    while (queue.length) {
      const cur = queue.shift()!;
      const cl = layer.get(cur) ?? 0;
      for (const nb of adj.get(cur) ?? []) {
        layer.set(nb, Math.max(layer.get(nb) ?? 0, cl + 1));
        remaining.set(nb, (remaining.get(nb) ?? 1) - 1);
        if ((remaining.get(nb) ?? 0) === 0) queue.push(nb);
      }
    }
    // any leftover (cycles) → layer 0
    for (const n of nodes) if (!layer.has(n.name)) layer.set(n.name, 0);

    const byLayer = new Map<number, string[]>();
    for (const n of nodes) {
      const l = layer.get(n.name) ?? 0;
      if (!byLayer.has(l)) byLayer.set(l, []);
      byLayer.get(l)!.push(n.name);
    }
    const maxRows = Math.max(1, ...[...byLayer.values()].map((v) => v.length));

    const out: LayoutNode[] = [];
    for (const [l, names] of byLayer) {
      const sorted = [...names].sort();
      const yStart = MARGIN + ((maxRows - sorted.length) * Y_GAP) / 2;
      sorted.forEach((name, i) => {
        out.push({
          name,
          x: MARGIN + l * X_GAP,
          y: yStart + i * Y_GAP,
          layer: l,
        });
      });
    }
    return out;
  }, [nodes, edges]);

  const maxLayer = layout.reduce((m, n) => Math.max(m, n.layer), 0);
  const rowsPerLayer = new Map<number, number>();
  for (const n of layout) {
    rowsPerLayer.set(n.layer, (rowsPerLayer.get(n.layer) ?? 0) + 1);
  }
  const maxRows = Math.max(1, ...rowsPerLayer.values());
  const width = MARGIN * 2 + (maxLayer + 1) * X_GAP + NODE_W;
  const height = MARGIN * 2 + maxRows * Y_GAP + NODE_H;

  const pos = useMemo(() => {
    const m = new Map<string, LayoutNode>();
    for (const n of layout) m.set(n.name, n);
    return m;
  }, [layout]);

  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(activeNode);
  const svgRef = useRef<SVGSVGElement>(null);

  // NOTE: activeNode only ever changes via this graph's own click handler
  // (which calls setFocus + onSelectNode together), so no effect sync is
  // needed — deriving would just duplicate state we already own.

  const focusIdx = focus ? nodes.findIndex((n) => n.name === focus) : -1;

  const moveFocus = useCallback(
    (dir: 1 | -1 | 0 | 2) => {
      if (nodes.length === 0) return;
      let idx = focusIdx < 0 ? 0 : focusIdx;
      if (dir === 1) idx = Math.min(nodes.length - 1, idx + 1);
      else if (dir === -1) idx = Math.max(0, idx - 1);
      else if (dir === 2) idx = nodes.length - 1;
      else idx = 0;
      const name = nodes[idx].name;
      setFocus(name);
      onSelectNode(name);
    },
    [focusIdx, nodes, onSelectNode],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === "Home") {
        e.preventDefault();
        moveFocus(0);
      } else if (e.key === "End") {
        e.preventDefault();
        moveFocus(2);
      } else if (e.key === "Enter" && focus) {
        e.preventDefault();
        onSelectNode(focus);
      }
    },
    [moveFocus, focus, onSelectNode],
  );

  const active = hover ?? focus;
  const connectedEdges = useMemo(() => {
    if (!active) return new Set<string>();
    const s = new Set<string>();
    for (const e of edges) {
      if (e.src === active || e.dst === active) s.add(e.edge);
    }
    return s;
  }, [active, edges]);

  return (
    <div
      className="rt-card relative h-full overflow-auto p-0"
      tabIndex={0}
      onKeyDown={onKeyDown}
      ref={(el) => el?.focus()}
    >
      <div className="flex items-center justify-between border-b border-edge px-4 py-2.5 text-[11px] text-fg-2">
        <span>
          Hover a node to trace its edges · click to jump to its findings
        </span>
        <span className="hidden items-center gap-2 sm:flex">
          <span className="rt-mono">←↑↓→</span> traverse
          <span className="rt-mono">·</span>
          <span className="rt-mono">enter</span> select
        </span>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${Math.max(width, 320)} ${Math.max(height, 160)}`}
        width="100%"
        style={{ background: "var(--surface)", display: "block", minHeight: 220 }}
        role="img"
        aria-label="service interaction graph"
      >
        <defs>
          <marker
            id="rt-arrow"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#a8a8a8" />
          </marker>
          <marker
            id="rt-arrow-hi"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#0095f6" />
          </marker>
        </defs>

        {/* edges */}
        {edges.map((e) => {
          const a = pos.get(e.src);
          const b = pos.get(e.dst);
          if (!a || !b) return null;
          const x1 = a.x + NODE_W;
          const y1 = a.y + NODE_H / 2;
          const x2 = b.x;
          const y2 = b.y + NODE_H / 2;
          const hi = connectedEdges.has(e.edge);
          return (
            <g key={e.edge}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={hi ? "#0095f6" : "#dbdbdb"}
                strokeWidth={hi ? 2.5 : 1.5}
                markerEnd={`url(#${hi ? "rt-arrow-hi" : "rt-arrow"})`}
              />
              <text
                x={(x1 + x2) / 2}
                y={(y1 + y2) / 2 - 6}
                textAnchor="middle"
                fontSize={10}
                fill={hi ? "#0095f6" : "#8e8e8e"}
                fontFamily="ui-monospace, SF Mono, Menlo, monospace"
                fontWeight={hi ? 600 : 400}
              >
                {e.p95_queue_ms.toFixed(2)}ms
              </text>
              <text
                x={(x1 + x2) / 2}
                y={(y1 + y2) / 2 + 8}
                textAnchor="middle"
                fontSize={9}
                fill="#c7c7c7"
                fontFamily="ui-monospace, SF Mono, Menlo, monospace"
              >
                {e.msg_type}
              </text>
            </g>
          );
        })}

        {/* nodes */}
        {layout.map((n) => {
          const nm = nodeByName.get(n.name);
          const critical = nm?.critical ?? false;
          const hasFinding = findingNodes.has(n.name);
          const isActive = active === n.name;
          const stroke = isActive
            ? "#0095f6"
            : hasFinding
              ? "#ed4956"
              : critical
                ? "#5b8def"
                : "#a8a8a8";
          const fill = isActive ? "rgba(0,149,246,0.06)" : "var(--surface)";
          return (
            <g
              key={n.name}
              transform={`translate(${n.x},${n.y})`}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHover(n.name)}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                setFocus(n.name);
                onSelectNode(n.name);
              }}
            >
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={8}
                fill={fill}
                stroke={stroke}
                strokeWidth={isActive ? 2 : 1.25}
              />
              <text
                x={NODE_W / 2}
                y={NODE_H / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={11}
                fill="#262626"
                fontFamily="ui-monospace, SF Mono, Menlo, monospace"
                fontWeight={600}
              >
                {n.name}
              </text>
              {critical && (
                <text
                  x={NODE_W - 8}
                  y={12}
                  textAnchor="end"
                  fontSize={10}
                  fill="#5b8def"
                  fontFamily="inherit"
                >
                  ◆
                </text>
              )}
              {hasFinding && (
                <text
                  x={8}
                  y={12}
                  textAnchor="start"
                  fontSize={10}
                  fill="#ed4956"
                  fontFamily="inherit"
                >
                  ▲
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {active && nodeByName.get(active) && (
        <NodeTooltip name={active} node={nodeByName.get(active)!} />
      )}
    </div>
  );
}

function NodeTooltip({
  name,
  node,
}: {
  name: string;
  node: { p95_processing_ms: number; messages: number; critical: boolean; in_degree: number };
}) {
  return (
    <div
      className="rt-card absolute right-3 top-3 p-3 text-xs shadow-lg"
      style={{ minWidth: 200 }}
      role="status"
    >
      <div className="mb-2 rt-mono text-[13px] font-semibold text-fg">{name}</div>
      <dl className="space-y-1.5">
        <div className="flex justify-between gap-3">
          <dt className="text-fg-2">p95 proc</dt>
          <dd className="rt-mono font-semibold text-fg">
            {node.p95_processing_ms.toFixed(3)} ms
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-fg-2">messages</dt>
          <dd className="rt-mono font-semibold text-fg">{node.messages}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-fg-2">in-degree</dt>
          <dd className="rt-mono font-semibold text-fg">{node.in_degree}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-fg-2">critical</dt>
          <dd>
            {node.critical ? (
              <span className="rt-sev rt-sev-info">critical ◆</span>
            ) : (
              <span className="rt-sev rt-sev-neutral">no</span>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}
