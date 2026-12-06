import { LRUCache } from "lru-cache";
import type { Evidence } from "./types";

export interface CachedResponse {
  body: unknown;
  evidence: Evidence;
}

/** Async so a disk cache (packages/core/src/node.ts) can implement it too. */
export interface ResponseCache {
  get(key: string): Promise<CachedResponse | undefined>;
  set(key: string, value: CachedResponse, ttlMs: number): Promise<void>;
}

export class MemoryCache implements ResponseCache {
  private lru: LRUCache<string, CachedResponse>;
  constructor(max = 2000) {
    this.lru = new LRUCache({ max, ttlAutopurge: false });
  }
  async get(key: string) {
    return this.lru.get(key);
  }
  async set(key: string, value: CachedResponse, ttlMs: number) {
    this.lru.set(key, value, { ttl: ttlMs });
  }
}

export const TTL = {
  price: 5 * 60_000,
  tokenInfo: 6 * 60 * 60_000,
  default: 30 * 60_000,
} as const;
