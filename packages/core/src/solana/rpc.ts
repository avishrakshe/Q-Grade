import { EvidenceStore, stableStringify } from "../evidence";
import { HttpError, RateLimiter, withRetry } from "../limiter";
import type { EvidenceId } from "../types";

/** Raw JSON-RPC transport. Live, recording and fixture implementations share this. */
export interface RpcTransport {
  call(method: string, params: unknown[]): Promise<unknown>;
}

export class RpcError extends Error {
  constructor(
    readonly method: string,
    readonly code: number | undefined,
    message: string,
  ) {
    super(message);
  }
}

export function rpcKey(method: string, params: unknown[]): string {
  return `${method} ${stableStringify(params)}`;
}

/** Strip any api-key query param so RPC URLs never reach logs. */
export function redactUrl(url: string): string {
  return url.replace(/(api[-_]?key=)[^&]+/gi, "$1***");
}

/** Methods that public RPC nodes throttle much harder than account reads. */
export const HEAVY_METHODS = new Set(["getTransaction", "getSignaturesForAddress", "getProgramAccounts"]);

export class HttpTransport implements RpcTransport {
  private id = 0;
  private limiter: RateLimiter;
  private heavy: RateLimiter;
  constructor(
    private readonly url: string,
    opts: { perSecond?: number; concurrency?: number; heavyPerSecond?: number; maxTries?: number } = {},
  ) {
    this.limiter = new RateLimiter(opts.perSecond ?? 8, opts.concurrency ?? 4, 1000);
    // heavy calls get their own, slower lane (on top of the shared one)
    this.heavy = new RateLimiter(Math.max(1, Math.round((opts.heavyPerSecond ?? opts.perSecond ?? 8) * 10)), 2, 10_000);
    this.maxTries = opts.maxTries ?? 8;
  }
  private readonly maxTries: number;
  call(method: string, params: unknown[]): Promise<unknown> {
    const once = () => this.limiter.run(() => this.post(method, params));
    const attempt = HEAVY_METHODS.has(method) ? () => this.heavy.run(once) : once;
    return withRetry(attempt, { maxTries: this.maxTries, baseDelayMs: 1000, maxDelayMs: 30_000 });
  }
  private async post(method: string, params: unknown[]): Promise<unknown> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params }),
    });
    if (!res.ok) {
      const ra = Number(res.headers.get("retry-after"));
      throw new HttpError(res.status, `RPC ${method} HTTP ${res.status} (${redactUrl(this.url)})`, Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined);
    }
    const j = (await res.json()) as { result?: unknown; error?: { code: number; message: string } };
    if (j.error) {
      // -32005 / 429-ish node errors are retryable
      if (j.error.code === -32005 || j.error.code === 429) throw new HttpError(429, j.error.message);
      throw new RpcError(method, j.error.code, `RPC ${method}: ${j.error.message}`);
    }
    return j.result;
  }
}

/** Wraps a transport and remembers every response, for writing fixtures. */
export class RecordingTransport implements RpcTransport {
  readonly recorded: Record<string, unknown> = {};
  constructor(private readonly inner: RpcTransport) {}
  async call(method: string, params: unknown[]) {
    try {
      const r = await this.inner.call(method, params);
      this.recorded[rpcKey(method, params)] = r;
      return r;
    } catch (e) {
      if (e instanceof RpcError) this.recorded[rpcKey(method, params)] = { __rpcError: { code: e.code, message: e.message } };
      throw e;
    }
  }
}

/** Deduplicates identical in-flight / repeated calls within a process (assets share authorities). */
export class DedupeTransport implements RpcTransport {
  private inflight = new Map<string, Promise<unknown>>();
  constructor(
    private readonly inner: RpcTransport,
    private readonly max = 20_000,
  ) {}
  call(method: string, params: unknown[]) {
    const k = rpcKey(method, params);
    let p = this.inflight.get(k);
    if (!p) {
      if (this.inflight.size >= this.max) this.inflight.clear();
      p = this.inner.call(method, params);
      p.catch(() => this.inflight.delete(k));
      this.inflight.set(k, p);
    }
    return p;
  }
}

/** Replays recorded responses; throws on anything not recorded so tests never hit the network. */
export class FixtureTransport implements RpcTransport {
  constructor(private readonly data: Record<string, unknown>) {}
  async call(method: string, params: unknown[]) {
    const k = rpcKey(method, params);
    if (!(k in this.data)) throw new Error(`fixture missing: ${k.slice(0, 200)}`);
    const v = this.data[k] as { __rpcError?: { code?: number; message: string } } | null;
    if (v && typeof v === "object" && v.__rpcError) throw new RpcError(method, v.__rpcError.code, v.__rpcError.message);
    return v;
  }
}

// ---------- typed reader with evidence ----------

export interface AccountJson {
  lamports: number;
  owner: string;
  executable: boolean;
  space?: number;
  data: unknown; // jsonParsed: {program, parsed, space} | [base64, "base64"]
}

export interface ParsedData {
  program: string;
  parsed: { type: string; info: Record<string, unknown> };
  space: number;
}

export function isParsed(d: unknown): d is ParsedData {
  return typeof d === "object" && d !== null && !Array.isArray(d) && "parsed" in d;
}

export function base64Data(d: unknown): Uint8Array | null {
  if (Array.isArray(d) && typeof d[0] === "string" && d[1] === "base64") return b64ToBytes(d[0]);
  return null;
}

export function b64ToBytes(s: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(s, "base64"));
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface SignatureInfo {
  signature: string;
  slot: number;
  blockTime: number | null;
  err: unknown;
}

export class SolanaReader {
  constructor(
    readonly transport: RpcTransport,
    readonly evidence: EvidenceStore,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  private record(method: string, params: unknown[], body: unknown, slot?: number): EvidenceId {
    return this.evidence.add(
      { source: "solana-rpc", method, params, fetchedAt: this.clock().toISOString(), slot },
      body,
    );
  }

  async getAccount(
    address: string,
    opts: { encoding?: "jsonParsed" | "base64"; dataSlice?: { offset: number; length: number } } = {},
  ): Promise<{ value: AccountJson | null; slot: number; evidenceId: EvidenceId }> {
    const cfg: Record<string, unknown> = { encoding: opts.encoding ?? "jsonParsed", commitment: "confirmed" };
    if (opts.dataSlice) cfg.dataSlice = opts.dataSlice;
    const params = [address, cfg];
    const r = (await this.transport.call("getAccountInfo", params)) as {
      context: { slot: number };
      value: AccountJson | null;
    };
    return { value: r.value, slot: r.context.slot, evidenceId: this.record("getAccountInfo", params, r, r.context.slot) };
  }

  async getBalance(address: string): Promise<{ lamports: number; slot: number; evidenceId: EvidenceId }> {
    const params = [address, { commitment: "confirmed" }];
    const r = (await this.transport.call("getBalance", params)) as { context: { slot: number }; value: number };
    return { lamports: r.value, slot: r.context.slot, evidenceId: this.record("getBalance", params, r, r.context.slot) };
  }

  /** Parsed token accounts of an owner for one token program. */
  async getTokenAccountsByOwner(
    owner: string,
    programId: string,
  ): Promise<{ accounts: { pubkey: string; mint: string; amount: string; decimals: number; uiAmount: number }[]; slot: number; evidenceId: EvidenceId }> {
    const params = [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }];
    const r = (await this.transport.call("getTokenAccountsByOwner", params)) as {
      context: { slot: number };
      value: { pubkey: string; account: AccountJson }[];
    };
    const accounts = r.value.flatMap((v) => {
      if (!isParsed(v.account.data)) return [];
      const info = v.account.data.parsed.info as {
        mint: string;
        tokenAmount: { amount: string; decimals: number; uiAmount: number | null; uiAmountString: string };
      };
      return [
        {
          pubkey: v.pubkey,
          mint: info.mint,
          amount: info.tokenAmount.amount,
          decimals: info.tokenAmount.decimals,
          uiAmount: Number(info.tokenAmount.uiAmountString),
        },
      ];
    });
    return { accounts, slot: r.context.slot, evidenceId: this.record("getTokenAccountsByOwner", params, r, r.context.slot) };
  }

  async getProgramAccounts(
    programId: string,
    filters: unknown[],
  ): Promise<{ accounts: { pubkey: string; data: string; lamports: number }[]; evidenceId: EvidenceId }> {
    const params = [programId, { encoding: "base64", commitment: "confirmed", filters }];
    const r = (await this.transport.call("getProgramAccounts", params)) as { pubkey: string; account: AccountJson }[];
    const accounts = r.map((x) => ({
      pubkey: x.pubkey,
      data: Array.isArray(x.account.data) ? String(x.account.data[0]) : "",
      lamports: x.account.lamports,
    }));
    return { accounts, evidenceId: this.record("getProgramAccounts", params, r) };
  }

  async getSignatures(address: string, limit: number, before?: string): Promise<{ sigs: SignatureInfo[]; evidenceId: EvidenceId }> {
    const params = [address, before ? { limit, before, commitment: "confirmed" } : { limit, commitment: "confirmed" }];
    const r = (await this.transport.call("getSignaturesForAddress", params)) as SignatureInfo[];
    return { sigs: r, evidenceId: this.record("getSignaturesForAddress", params, r) };
  }

  async getTransaction(signature: string): Promise<{ tx: ParsedTx | null; evidenceId: EvidenceId }> {
    const params = [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }];
    let r: ParsedTx | null;
    try {
      r = (await this.transport.call("getTransaction", params)) as ParsedTx | null;
    } catch (e) {
      // -32015: transaction version newer than we can request — skip it rather than fail the chain
      if (e instanceof RpcError && e.code === -32015) r = null;
      else throw e;
    }
    return { tx: r, evidenceId: this.record("getTransaction", params, r, r?.slot) };
  }
}

// jsonParsed transaction shape (subset)
export interface ParsedIx {
  programId: string;
  program?: string;
  parsed?: { type: string; info: Record<string, unknown> } | string;
  accounts?: string[];
  data?: string;
  stackHeight?: number | null;
}
export interface ParsedTx {
  slot: number;
  blockTime: number | null;
  meta: {
    err: unknown;
    innerInstructions?: { index: number; instructions: ParsedIx[] }[] | null;
    logMessages?: string[] | null;
  } | null;
  transaction: {
    signatures: string[];
    message: {
      accountKeys: { pubkey: string; signer: boolean; writable: boolean }[];
      instructions: ParsedIx[];
    };
  };
}
