// Node-only helpers (disk cache, env loading). Import via "@q-grade/core/node".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CachedResponse, ResponseCache } from "./cache";

/** Disk cache for the scanner: one JSON file per request under `dir`. */
export class DiskCache implements ResponseCache {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }
  private file(key: string) {
    return join(this.dir, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);
  }
  async get(key: string): Promise<CachedResponse | undefined> {
    const f = this.file(key);
    if (!existsSync(f)) return undefined;
    const e = JSON.parse(readFileSync(f, "utf8")) as { expires: number; value: CachedResponse };
    return e.expires > Date.now() ? e.value : undefined;
  }
  async set(key: string, value: CachedResponse, ttlMs: number) {
    writeFileSync(this.file(key), JSON.stringify({ expires: Date.now() + ttlMs, value }));
  }
}

/** Walk up from `start` to find the repo root (pnpm-workspace.yaml). */
export function findRepoRoot(start = process.cwd()): string {
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, "pnpm-workspace.yaml"))) return d;
    const up = dirname(d);
    if (up === d) return resolve(start);
    d = up;
  }
}

/** Load <repo>/.env into process.env (Node ≥ 20.12), if present. */
export function loadRepoEnv(): string {
  const root = findRepoRoot();
  const f = join(root, ".env");
  if (existsSync(f)) process.loadEnvFile(f);
  return root;
}
