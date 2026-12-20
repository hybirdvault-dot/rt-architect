import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  // React Compiler + partial prefetching (kept from the scaffold).
  cacheComponents: true,
  // The preview gateway (and local browser at 127.0.0.1) reach the dev server
  // with a different Host header than Next expects; allow them so the HMR
  // websocket and dev resources are not blocked (a block here silently breaks
  // client hydration).
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "0.0.0.0",
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
