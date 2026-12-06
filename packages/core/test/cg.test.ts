import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CgClient, CgError } from "../src/cg/client";
import { marketCapOf, toNum, tokenInfo, tokensMulti } from "../src/cg/endpoints";
import { EvidenceStore } from "../src/evidence";
import { CG_FIXTURE_MINTS } from "./cases";
import { FixtureCache, loadCgFixture } from "./fixtures";

const fixtureClient = () =>
  new CgClient({ apiKey: "test", evidence: new EvidenceStore(), cache: new FixtureCache(loadCgFixture()) });

describe("CoinGecko endpoints (recorded responses)", () => {
  it("tokensMulti parses and keys tokens by mint", async () => {
    const { tokens } = await tokensMulti(fixtureClient(), CG_FIXTURE_MINTS);
    const usdc = tokens.get("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(usdc?.data.attributes.symbol).toBe("USDC");
    const cap = marketCapOf(usdc?.data, usdc?.evidenceId ?? null);
    // CoinGecko's verified USDC market cap spans all chains; only Solana supply is at stake here
    expect(cap.basis).toBe("solana_supply");
    expect(cap.usd).toBeCloseTo(Number(usdc!.data.attributes.fdv_usd));
    expect(cap.usd).toBeGreaterThan(1e9);
    expect(cap.evidenceId).toMatch(/^cg_/);
  });

  it("tokenInfo exposes authority flags (not addresses)", async () => {
    const r = await tokenInfo(fixtureClient(), CG_FIXTURE_MINTS[0]!);
    expect(["yes", "no"]).toContain(r.data.data.attributes.mint_authority);
  });

  it("marketCapOf falls back to FDV, labelled, and never invents", () => {
    const t = (mc: string | null, fdv: string | null, reserve: string | null = "10") =>
      ({ id: "x", attributes: { address: "a", name: "n", symbol: "s", market_cap_usd: mc, fdv_usd: fdv, total_reserve_in_usd: reserve } }) as never;
    expect(marketCapOf(t(null, "50"), "e").basis).toBe("fdv");
    expect(marketCapOf(t("0.0", "50"), "e")).toMatchObject({ usd: 50, basis: "fdv" });
    // FDV without a market cap is refused when it dwarfs liquidity (dust tokens with absurd supplies)
    const dust = marketCapOf(t(null, "60000000000000", "1.2"), "e");
    expect(dust).toMatchObject({ usd: null, basis: "fdv", evidenceId: "e" });
    expect(dust.note).toMatch(/not credible/);
    expect(marketCapOf(t(null, "50", null), "e").usd).toBeNull();
    expect(marketCapOf(t(null, null), "e")).toMatchObject({ usd: null, basis: null });
    expect(marketCapOf(t("40", "50"), "e")).toMatchObject({ usd: 40, basis: "market_cap" });
    expect(marketCapOf(t("500", "50"), "e")).toMatchObject({ usd: 50, basis: "solana_supply" });
    expect(marketCapOf(undefined, null).usd).toBeNull();
  });

  it("toNum returns null, not 0, for missing values", () => {
    expect(toNum(null)).toBeNull();
    expect(toNum("")).toBeNull();
    expect(toNum("abc")).toBeNull();
    expect(toNum("1.5")).toBe(1.5);
  });
});

describe("CgClient", () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  it("sends the key as a header, retries 429, records evidence without the key", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("slow down", { status: 429 }))
      .mockResolvedValueOnce(ok({ a: 1 }));
    const evidence = new EvidenceStore();
    const c = new CgClient({ apiKey: "SECRET", evidence, fetch: fetchMock, retryBaseMs: 1 });
    const r = await c.get("/x", { q: 1, skip: undefined }, z.looseObject({ a: z.number() }));
    expect(r.data.a).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(String(url)).toBe("https://pro-api.coingecko.com/api/v3/x?q=1");
    expect((init!.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("SECRET");
    expect(JSON.stringify(evidence.all())).not.toContain("SECRET");
    expect(evidence.get(r.evidenceId)?.path).toBe("/x");
  });

  it("serves the second call from cache", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok({ a: 1 }));
    const c = new CgClient({ apiKey: "k", evidence: new EvidenceStore(), fetch: fetchMock });
    const s = z.looseObject({ a: z.number() });
    const a = await c.get("/y", {}, s);
    const b = await c.get("/y", {}, s);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.evidenceId).toBe(b.evidenceId);
  });

  it("does not retry 4xx and rejects unexpected shapes", async () => {
    const f404 = vi.fn<typeof fetch>().mockResolvedValue(new Response("nope", { status: 404 }));
    const c = new CgClient({ apiKey: "k", evidence: new EvidenceStore(), fetch: f404, retryBaseMs: 1 });
    await expect(c.get("/z", {}, z.any())).rejects.toThrow(/404/);
    expect(f404).toHaveBeenCalledTimes(1);

    const fBad = vi.fn<typeof fetch>().mockResolvedValue(ok({ b: "x" }));
    const c2 = new CgClient({ apiKey: "k", evidence: new EvidenceStore(), fetch: fBad });
    await expect(c2.get("/w", {}, z.looseObject({ a: z.number() }))).rejects.toBeInstanceOf(CgError);
  });

  it("refuses to start without a key", () => {
    expect(() => new CgClient({ apiKey: "", evidence: new EvidenceStore() })).toThrow(/COINGECKO_API_KEY/);
  });
});
