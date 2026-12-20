"use client";

// components/primitives.tsx
// Shared Instagram-inspired primitives: soft cards with gradient header
// underlines, severity pills, metric tiles, story-ring chips. Keeps the page
// components terse and visually consistent.

import { forwardRef, type ReactNode } from "react";

/** A soft card with optional title row + IG gradient underline. */
export function Panel({
  title,
  subtitle,
  right,
  children,
  className = "",
  active = false,
  id,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  active?: boolean;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={
        "rt-card p-5 " +
        (active ? "ring-2 ring-accent/30 " : "") +
        className
      }
      style={active ? { borderColor: "var(--accent)" } : undefined}
    >
      {(title !== undefined || right !== undefined) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title !== undefined && (
              <h2 className="text-base font-semibold tracking-tight text-fg">
                {title}
              </h2>
            )}
            {subtitle !== undefined && (
              <p className="mt-0.5 text-xs text-fg-2">{subtitle}</p>
            )}
          </div>
          {right ? <div className="shrink-0 text-xs text-fg-2">{right}</div> : null}
        </header>
      )}
      <div>{children}</div>
    </section>
  );
}

/** A subtle divider line. */
export function Divider({ className = "" }: { className?: string }) {
  return <div className={`h-px bg-edge ${className}`} aria-hidden />;
}

/** A small neutral label badge. */
export function Tag({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "critical" | "warning" | "info" | "success";
}) {
  const cls =
    tone === "accent"
      ? "rt-sev-info"
      : tone === "critical"
        ? "rt-sev-critical"
        : tone === "warning"
          ? "rt-sev-warning"
          : tone === "info"
            ? "rt-sev-info"
            : tone === "success"
              ? "rt-sev-success"
              : "rt-sev-neutral";
  return <span className={`rt-sev ${cls}`}>{children}</span>;
}

/** Severity pill with IG-engagement-style coloring. */
export function SeverityTag({
  severity,
}: {
  severity: "critical" | "warning" | "info";
}) {
  if (severity === "critical")
    return <span className="rt-sev rt-sev-critical">Critical</span>;
  if (severity === "warning")
    return <span className="rt-sev rt-sev-warning">Warning</span>;
  return <span className="rt-sev rt-sev-info">Info</span>;
}

/** Story-ring style chip — used for tool navigation. */
export const Chip = forwardRef<
  HTMLButtonElement,
  {
    children: ReactNode;
    onClick?: () => void;
    active?: boolean;
    disabled?: boolean;
    title?: string;
    small?: boolean;
  }
>(function Chip({ children, onClick, active, disabled, title }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className="rt-chip"
      data-active={active ? "true" : "false"}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
});

/** A large metric tile (value + label). */
export function Metric({
  value,
  label,
  tone = "default",
}: {
  value: ReactNode;
  label: ReactNode;
  tone?: "default" | "critical" | "warning" | "success" | "accent";
}) {
  const color =
    tone === "critical"
      ? "var(--critical)"
      : tone === "warning"
        ? "var(--warning)"
        : tone === "success"
          ? "var(--success)"
          : tone === "accent"
            ? "var(--accent)"
            : "var(--text)";
  return (
    <div className="rt-metric">
      <span className="rt-metric-value" style={{ color }}>
        {value}
      </span>
      <span className="rt-metric-label">{label}</span>
    </div>
  );
}

/** Format a byte count. */
export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / 1024 / 1024).toFixed(2)} MiB`;
}
