import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CachedResponse, ResponseCache } from "../src/cache";
import { EvidenceStore } from "../src/evidence";
import { FixtureTransport, SolanaReader } from "../src/solana/rpc";

export const FIXTURE_DIR = join(__dirname, "..", "..", "..", "data", "fixtures");

export interface RpcFixtureFile {
  recordedAt: string;
  rpc: Record<string, unknown>;
}

export function loadRpcFixture(name: string): RpcFixtureFile {
  const f = join(FIXTURE_DIR, "rpc", `${name}.json`);
  if (!existsSync(f)) throw new Error(`missing fixture ${f} — run: pnpm fixtures:record`);
  return JSON.parse(readFileSync(f, "utf8")) as RpcFixtureFile;
}

export function fixtureReader(name: string): { reader: SolanaReader; now: Date; evidence: EvidenceStore } {
  const fx = loadRpcFixture(name);
  const now = new Date(fx.recordedAt);
  const evidence = new EvidenceStore();
  return { reader: new SolanaReader(new FixtureTransport(fx.rpc), evidence, () => now), now, evidence };
}

/** Cache pre-filled with recorded CoinGecko responses; misses throw so tests never hit the API. */
export class FixtureCache implements ResponseCache {
  constructor(private readonly entries: Record<string, CachedResponse>) {}
  async get(key: string) {
    const v = this.entries[key];
    if (!v) throw new Error(`CoinGecko fixture missing: ${key}`);
    return v;
  }
  async set() {}
}

export function loadCgFixture(): Record<string, CachedResponse> {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, "cg", "responses.json"), "utf8")) as Record<string, CachedResponse>;
}
