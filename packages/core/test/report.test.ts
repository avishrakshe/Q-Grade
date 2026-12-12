import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair, PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import type { CachedResponse } from "../src/cache";
import { CgClient } from "../src/cg/client";
import { marketCapOf, tokensMulti } from "../src/cg/endpoints";
import { EvidenceStore } from "../src/evidence";
import { rateToken } from "../src/rating/powers";
import { EmptyRegistry } from "../src/registry/client";
import { exposureReport, holderKeyType, type ExposureReport } from "../src/report";
import { FixtureTransport, SolanaReader } from "../src/solana/rpc";
import { FIXTURE_DIR, FixtureCache } from "./fixtures";
import { REPORT_CASES } from "./reportCases";

interface ReportFixture {
  name: string;
  mint: string;
  recordedAt: string;
  rpc: Record<string, unknown>;
  cg: Record<string, CachedResponse>;
}

const load = (name: string): ReportFixture => {
  const f = join(FIXTURE_DIR, "report", `${name}.json`);
  if (!existsSync(f)) throw new Error(`missing ${f} — run: pnpm fixtures:report`);
  return JSON.parse(readFileSync(f, "utf8")) as ReportFixture;
};

async function reportFor(name: string): Promise<ExposureReport> {
  const fx = load(name);
  const now = new Date(fx.recordedAt);
  const evidence = new EvidenceStore();
  const client = new CgClient({ apiKey: "test", evidence, cache: new FixtureCache(fx.cg) });
  const reader = new SolanaReader(new FixtureTransport(fx.rpc), evidence, () => now);
  const { tokens } = await tokensMulti(client, [fx.mint]);
  const td = tokens.get(fx.mint);
  const rating = await rateToken({ reader, registry: new EmptyRegistry(), now, checkHistory: false }, fx.mint, marketCapOf(td?.data, td?.evidenceId ?? null));
  return exposureReport({ cg: client, now, evidence: (id) => evidence.get(id) }, { ...rating, symbol: td?.data.attributes.symbol ?? null });
}

describe("Quantum Exposure Report (recorded CoinGecko + RPC responses)", () => {
  it.each([...REPORT_CASES.map((c) => c.name), "fresh-pool"])("%s: every factor is sourced or explicitly NR", async (name) => {
    const r = await reportFor(name);
    expect(r.factors.map((f) => f.id)).toEqual(["authority", "value_at_risk", "holder_keys", "concentration", "migration", "pq_backup", "liquidity"]);
    for (const f of r.factors) {
      expect(f.explanation.length).toBeGreaterThan(10);
      // a factor that reports a number must point at the response it came from
      if (typeof f.value === "number" && f.id !== "authority") expect(f.evidence.length).toBeGreaterThan(0);
      for (const id of f.evidence) expect(id).toMatch(/^(cg|rpc)_/);
    }
    for (const s of Object.values(r.sources)) expect(["coingecko", "solana-rpc"]).toContain(s.source);
    expect(r.summary).toContain(r.grade);
    expect(r.disclaimer).toMatch(/not a security audit/);
  });

  it("USDC: mint and freeze are multisigs, value at risk is a stress test of the market cap", async () => {
    const r = await reportFor("usdc");
    expect(r.grade).toBe("BBB");
    expect(r.authorities.map((a) => [a.power, a.rotation])).toEqual([
      ["mint", "multisig"],
      ["freeze", "multisig"],
    ]);
    expect(r.market.valueAtRiskUsd).toBeGreaterThan(0);
    expect(r.market.valueAtRiskUsd!).toBeLessThan(r.market.exposedValueUsd!);
    expect(r.factors.find((f) => f.id === "migration")!.level).toBe("watch");
  });

  it("liquidity ignores pools paired with mispriced tokens (CoinGecko lists junk USDC pools at billions)", async () => {
    const r = await reportFor("usdc");
    const liq = r.factors.find((f) => f.id === "liquidity")!;
    expect(r.pools.length).toBeGreaterThan(0);
    for (const p of r.pools) expect(p.name).toMatch(/^(SOL|USDC|USDT|USD₮)\s*\/\s*(SOL|USDC|USDT|USD₮)/);
    expect(liq.value as number).toBeLessThan(1e9);
    expect(liq.explanation).toMatch(/left out/);
  });

  it("JUP and BONK: nothing to steal at the mint, but holder keys are still measured", async () => {
    for (const name of ["jup", "bonk"]) {
      const r = await reportFor(name);
      expect(r.grade).toBe("AAA");
      expect(r.factors.find((f) => f.id === "migration")!.level).toBe("good");
      expect(r.holders.top.length).toBeGreaterThan(10);
      expect(r.holders.keypairPercent).not.toBeNull();
      expect(r.security.top10Percent).toBeGreaterThan(0);
      // CoinGecko's yes/no flags agree with RPC for these
      expect(r.security.crossCheck).toEqual([]);
    }
  });

  it("fresh pool: missing holder data stays NR instead of becoming zero", async () => {
    const r = await reportFor("fresh-pool");
    const hk = r.factors.find((f) => f.id === "holder_keys")!;
    if (r.holders.top.length === 0) {
      expect(hk.level).toBe("nr");
      expect(hk.value).toBeNull();
    }
  });
});

describe("holderKeyType", () => {
  it("tells keypairs from PDAs", () => {
    const kp = Keypair.generate().publicKey.toBase58();
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from("vault")], new PublicKey("SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf"));
    expect(holderKeyType(kp)).toBe("keypair");
    expect(holderKeyType(pda.toBase58())).toBe("program");
    expect(holderKeyType("not-an-address")).toBe("unknown");
  });
});
