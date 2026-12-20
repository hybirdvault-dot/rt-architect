# RTArchitect — Interactive Console

The interactive verdict console for RTArchitect. A polished, Instagram-inspired
single-page dashboard over a deterministic QNX IPC verdict, with a GLM-powered
agent panel for grounded explanation.

**Live:** <https://rtarchitect-console-ui8p.zai-ai.site>

![Status](https://img.shields.io/badge/status-live-0095f6)
![Stack](https://img.shields.io/badge/Next.js-16.5-000)
![Engine](https://img.shields.io/badge/engine-deterministic-2ecc71)

## What it shows

- **Hero card** — verdict summary with critical / warning / total / events
  metric tiles, provenance (path · sha256 · size), and the live engine
  recompute badge.
- **Story-ring tool nav** — five tools (`Analyze`, `Compare`, `Drill CI`,
  `Replay`, `Graph`) plus an `Export` button, each rendered as an
  Instagram-style story ring.
- **Findings feed** — every finding (F-001 … F-008) as an Instagram-post-style
  card with severity pill, rule chip, node mention, expandable evidence,
  observed / thresholds / recommendation.
- **Service graph** — interactive directed graph; hover traces in/out edges,
  click jumps to that node's findings, arrow keys traverse nodes.
- **Edge metrics** — full p95 queue / processing / total table; click any edge
  to expand its bootstrap 95% CI with a 16-bin sparkline of the resample
  distribution.
- **Compare** — flawed vs fixed side-by-side; findings that clear on the fix
  are struck through with a `Cleared` tag, findings that persist (e.g.
  `SPOF-001`) get a `Stays` tag.
- **Replay** — animate the flawed → fixed transition; scrub to any intermediate
  state. `SPOF-001` glows at the end as the finding that survives.
- **Node metrics** — per-service p95 processing, in-degree, blocked counts,
  low-priority work ratio.
- **Agent panel** — DM-style chat with the Z.ai GLM agent (via ZCode),
  5-second bound, deterministic fallback when offline or on error. Source
  badge `[GLM]` or `[Fallback]` + elapsed ms.
- **Event stream** — live tail of the parsed slog2 events, pause / resume.

## Design

- **Instagram-inspired aesthetic** — light canvas, soft cards, story-ring
  navigation, IG gradient accents (`#f09433 → #dc2743 → #bc1888`), DM-style
  agent bubbles, IG-blue primary buttons.
- **Mobile-first** — single column on mobile, three-column grid on desktop.
- **Polished motion** — reveal-up entrances, skeleton shimmer on boot,
  bubble-in for chat messages, erase animation for the replay.
- **Deterministic core** — every number is computed by a TypeScript port of
  the Python rule engine. The agent explains the verdict; it never replaces
  the deterministic core.

## Stack

- Next.js 16 (App Router, Turbopack, Cache Components, standalone output)
- React 19
- Tailwind CSS v4 (CSS-first theme tokens)
- framer-motion (used for entrance + bubble animations)
- `z-ai-web-dev-sdk` (GLM via ZCode — agent route at `/api/agent`)

## Run locally

```bash
cd console
npm install
npm run dev
# open http://localhost:3000
```

Production build:

```bash
npm run build
npm run start
```

## Architecture

```
console/
├── app/
│   ├── api/agent/route.ts    # GLM-backed agent route (5s bound, deterministic fallback)
│   ├── globals.css           # Instagram-inspired design system
│   ├── layout.tsx            # metadata + viewport
│   └── page.tsx              # main dashboard composition
├── components/
│   ├── AgentPanel.tsx        # DM-style chat
│   ├── BootSequence.tsx      # skeleton shimmer while fetching report.json
│   ├── ComparePanel.tsx      # flawed vs fixed columns
│   ├── EdgeCIPanel.tsx       # edge metrics + bootstrap CI drill
│   ├── FindingsList.tsx      # IG-post-style finding cards
│   ├── MiniLog.tsx           # live event stream
│   ├── ReplayPanel.tsx       # flawed → fixed animation + scrubber
│   ├── ServiceGraph.tsx      # interactive SVG service graph
│   ├── StatusBar.tsx         # sticky top header with avatar + status
│   ├── primitives.tsx        # Panel / Chip / Metric / SeverityTag
│   └── useRtarchData.ts      # live fetch + recompute hook
└── lib/
    ├── data.ts               # report.json wire types + verdict assembly
    ├── engine.ts             # deterministic TS engine (parser / metrics / rules / bootstrap CI)
    └── fallback.ts           # embedded fallback report for offline / error
```

## Data sources

At runtime the console fetches (client-side, from public GitHub raw URLs):

- `docs/demo/report.json` — the committed verdict
- `examples/logs/real_qnx_flawed_slog2.txt` — the raw flawed capture
- `examples/logs/real_qnx_fixed_slog2.txt` — the raw fixed capture

If the fetch fails, an embedded copy of the verdict loads with an `Embedded`
badge so the console is never blank.

## Engine parity

The TypeScript engine in `lib/engine.ts` is a faithful port of the Python
reference implementation. The live engine recomputes the findings from the
fetched raw log and the console compares its result to the committed verdict.
The status bar shows `Engine ✓` when they agree.

## Agent (GLM via ZCode)

The agent route at `/api/agent` calls Z.ai GLM through the `z-ai-web-dev-sdk`
with a 5-second hard bound. On any failure — timeout, network error, invalid
response — the route returns a deterministic summary grounded in the verdict
JSON only. The chat bubble shows `[GLM]` for live responses and `[Fallback]`
for deterministic ones, with the elapsed ms.

Built by **Ammar**.
