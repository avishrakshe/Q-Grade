// Node-only helpers (disk cache, env loading). Import via "@q-grade/core/node".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CachedResponse, ResponseCache } from "./cache";
import { rpcKey, type RpcTransport } from "./solana/rpc";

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

/**
 * Disk-backed RPC cache for the scanner. Transactions are immutable (kept 30 days);
 * account state and signature lists expire after `ttlMs` (default 6 h).
 */
export class DiskRpcTransport implements RpcTransport {
  private cache: DiskCache;
  constructor(
    private readonly inner: RpcTransport,
    dir: string,
    private readonly ttlMs = 6 * 60 * 60_000,
  ) {
    this.cache = new DiskCache(dir);
  }
  async call(method: string, params: unknown[]): Promise<unknown> {
    const k = rpcKey(method, params);
    const hit = await this.cache.get(k);
    if (hit) return hit.body;
    const body = await this.inner.call(method, params);
    const ttl = method === "getTransaction" && body !== null ? 30 * 86_400_000 : this.ttlMs;
    await this.cache.set(k, { body, evidence: { id: "", source: "solana-rpc", params, fetchedAt: "", sha256: "" } }, ttl);
    return body;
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
