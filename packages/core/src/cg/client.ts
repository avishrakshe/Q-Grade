import type { z } from "zod";
import { MemoryCache, TTL, type ResponseCache } from "../cache";
import { EvidenceStore, stableStringify } from "../evidence";
import { HttpError, RateLimiter, withRetry } from "../limiter";
import type { EvidenceId } from "../types";

export interface CgClientOptions {
  apiKey: string;
  baseUrl?: string;
  evidence: EvidenceStore;
  cache?: ResponseCache;
  fetch?: typeof fetch;
  /** Analyst plan allows 500/min; keep headroom */
  perMinute?: number;
  concurrency?: number;
  maxTries?: number;
  retryBaseMs?: number;
}

export type Params = Record<string, string | number | boolean | undefined>;

export interface CgResult<T> {
  data: T;
  evidenceId: EvidenceId;
}

export class CgError extends Error {}

/**
 * CoinGecko Pro API client. Auth via `x-cg-pro-api-key` header (never logged, never in evidence).
 * Rate limited, retried on 429/5xx, cached, and every response is recorded as evidence.
 */
export class CgClient {
  readonly evidence: EvidenceStore;
  private readonly baseUrl: string;
  private readonly cache: ResponseCache;
  private readonly limiter: RateLimiter;
  private readonly fetchFn: typeof fetch;
  private readonly maxTries: number;
  private readonly retryBaseMs: number;

  constructor(private readonly opts: CgClientOptions) {
    if (!opts.apiKey) throw new CgError("COINGECKO_API_KEY is not set");
    this.evidence = opts.evidence;
    this.baseUrl = (opts.baseUrl ?? "https://pro-api.coingecko.com/api/v3").replace(/\/$/, "");
    this.cache = opts.cache ?? new MemoryCache();
    this.limiter = new RateLimiter(opts.perMinute ?? 400, opts.concurrency ?? 8);
    this.fetchFn = opts.fetch ?? fetch;
    this.maxTries = opts.maxTries ?? 4;
    this.retryBaseMs = opts.retryBaseMs ?? 500;
  }

  async get<S extends z.ZodType>(
    path: string,
    params: Params,
    schema: S,
    ttlMs: number = TTL.default,
  ): Promise<CgResult<z.infer<S>>> {
    const clean = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined) as [string, string | number | boolean][],
    );
    const key = `${path}?${stableStringify(clean)}`;

    let cached = await this.cache.get(key);
    if (!cached) {
      const body = await this.limiter.run(() =>
        withRetry(() => this.fetchOnce(path, clean), { maxTries: this.maxTries, baseDelayMs: this.retryBaseMs }),
      );
      const fetchedAt = new Date().toISOString();
      const id = this.evidence.add({ source: "coingecko", path, params: clean, fetchedAt }, body);
      cached = { body, evidence: this.evidence.get(id)! };
      await this.cache.set(key, cached, ttlMs);
    } else {
      this.evidence.put(cached.evidence);
    }

    const parsed = schema.safeParse(cached.body);
    if (!parsed.success) {
      throw new CgError(`CoinGecko ${path}: unexpected response shape: ${parsed.error.message.slice(0, 500)}`);
    }
    return { data: parsed.data, evidenceId: cached.evidence.id };
  }

  private async fetchOnce(path: string, params: Record<string, string | number | boolean>): Promise<unknown> {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const url = `${this.baseUrl}${path}${qs ? `?${qs}` : ""}`;
    const res = await this.fetchFn(url, {
      headers: { "x-cg-pro-api-key": this.opts.apiKey, accept: "application/json" },
    });
    if (!res.ok) {
      const ra = res.headers.get("retry-after");
      const text = (await res.text()).slice(0, 300);
      throw new HttpError(res.status, `CoinGecko ${path} -> HTTP ${res.status}: ${text}`, ra ? Number(ra) * 1000 : undefined);
    }
    return res.json();
  }
}
