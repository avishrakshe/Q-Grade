import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const repoRoot = path.join(__dirname, "..", "..");

// Secrets live in the repo-root .env (one file for scanner and web). Values already set in the
// environment (e.g. on Vercel) win; the key is only read server-side via process.env.
const rootEnv = path.join(repoRoot, ".env");
if (existsSync(rootEnv)) {
  const before = { ...process.env };
  process.loadEnvFile(rootEnv);
  for (const [k, v] of Object.entries(before)) process.env[k] = v;
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@q-grade/core"],
  // snapshots live in <repo>/data/snapshots and are read with fs at runtime
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    "/**": ["../../data/snapshots/latest.json", "../../data/snapshots/evidence-latest.json", "../../data/snapshots/20*.json"],
  },
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
