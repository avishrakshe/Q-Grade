import pLimit from "p-limit";

/**
 * Concurrency + sliding-window rate limiter.
 * `perMinute` calls per rolling 60 s, at most `concurrency` in flight.
 */
export class RateLimiter {
  private readonly limit: ReturnType<typeof pLimit>;
  private readonly stamps: number[] = [];

  constructor(
    private readonly perWindow: number,
    concurrency: number,
    private readonly windowMs = 60_000,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    this.limit = pLimit(concurrency);
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    return this.limit(async () => {
      await this.acquire();
      return fn();
    });
  }

  private async acquire(): Promise<void> {
    for (;;) {
      const t = this.now();
      while (this.stamps.length && this.stamps[0]! <= t - this.windowMs) this.stamps.shift();
      if (this.stamps.length < this.perWindow) {
        this.stamps.push(t);
        return;
      }
      await this.sleep(this.stamps[0]! + this.windowMs - t + 5);
    }
  }
}

export interface RetryOptions {
  maxTries: number;
  baseDelayMs: number;
  /** cap for exponential backoff (Retry-After from the server may exceed it) */
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

export function isRetryable(e: unknown): boolean {
  if (e instanceof HttpError) return e.status === 429 || e.status >= 500;
  // network errors (fetch TypeError, ECONNRESET...)
  return e instanceof TypeError || (e instanceof Error && /ECONN|ETIMEDOUT|socket|network/i.test(e.message));
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let lastErr: unknown;
  for (let attempt = 0; attempt < opts.maxTries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isRetryable(e) || attempt === opts.maxTries - 1) throw e;
      const backoff = Math.min(opts.maxDelayMs ?? Infinity, opts.baseDelayMs * 2 ** attempt) + Math.floor(Math.random() * opts.baseDelayMs);
      const wait = e instanceof HttpError && e.retryAfterMs ? Math.max(e.retryAfterMs, backoff) : backoff;
      await sleep(wait);
    }
  }
  throw lastErr;
}
