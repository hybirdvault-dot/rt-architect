import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RTArchitect — QNX IPC Verdict Console",
  description:
    "Deterministic QNX IPC architectural analysis presented as a polished console: service graph, latency metrics with bootstrap 95% CIs, a 5-rule verdict engine over real slog2 captures, and a GLM-powered agent. Built by Ammar.",
  applicationName: "RTArchitect",
  authors: [{ name: "Ammar", url: "https://github.com/hybirdvault-dot/rt-architect" }],
  keywords: [
    "QNX",
    "real-time",
    "IPC",
    "message passing",
    "latency",
    "architecture analysis",
    "deterministic",
    "GLM",
    "ZCode",
    "Z.ai",
  ],
  openGraph: {
    title: "RTArchitect — QNX IPC Verdict Console",
    description:
      "Deterministic QNX IPC architectural analysis: service graph, latency metrics with bootstrap 95% CIs, and a 5-rule verdict engine over real slog2 captures. Built by Ammar.",
    type: "website",
    siteName: "RTArchitect",
  },
  twitter: {
    card: "summary_large_image",
    title: "RTArchitect — QNX IPC Verdict Console",
    description:
      "Deterministic QNX IPC architectural analysis with a 5-rule verdict engine. Built by Ammar.",
  },
};

export const viewport: Viewport = {
  themeColor: "#fafafa",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col bg-bg text-fg">{children}</body>
    </html>
  );
}
