"use client";

// components/BootSequence.tsx
// Instagram-style loading skeleton: shimmer cards + bouncing dots while
// report.json is being fetched from the live GitHub raw URL.

export function BootSequence({
  progress,
  statusText,
}: {
  progress: number; // 0..100
  statusText: string;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="rt-card p-6 rt-reveal">
        <div className="flex items-center gap-3">
          <div className="rt-avatar" style={{ width: 44, height: 44 }}>
            RT
          </div>
          <div className="flex-1">
            <div className="rt-skeleton h-4 w-32" />
            <div className="rt-skeleton mt-2 h-3 w-48" />
          </div>
          <div className="flex gap-1">
            <span className="rt-dot" />
            <span className="rt-dot" />
            <span className="rt-dot" />
          </div>
        </div>

        <div className="mt-5 rt-gradient-bar" />

        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rt-skeleton h-20" />
          <div className="rt-skeleton h-20" />
          <div className="rt-skeleton h-20" />
        </div>

        <div className="mt-4 space-y-2">
          <div className="rt-skeleton h-10" />
          <div className="rt-skeleton h-10" />
          <div className="rt-skeleton h-10" />
        </div>

        <div className="mt-5 flex items-center justify-between text-xs text-fg-2">
          <span>{statusText}</span>
          <span className="rt-mono font-semibold text-accent">
            {Math.round(progress)}%
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-alt">
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{
              width: `${Math.max(4, progress)}%`,
              background: "var(--gradient)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
