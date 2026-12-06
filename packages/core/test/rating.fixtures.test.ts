import { describe, expect, it } from "vitest";
import { rateProgram, rateToken } from "../src/rating/powers";
import { EmptyRegistry, StaticRegistry, type RegistrySource } from "../src/registry/client";
import { SQUADS_V4_PROGRAM_ID } from "../src/constants";
import { v4VaultPda } from "../src/solana/squads";
import type { Power } from "../src/types";
import { fixtureReader } from "./fixtures";

function deps(name: string, registry: RegistrySource = new EmptyRegistry()) {
  const { reader, now, evidence } = fixtureReader(name);
  return { deps: { reader, registry, now }, evidence };
}
const byType = (powers: Power[], t: Power["type"]) => powers.find((p) => p.type === t)!;

describe("fixture: classic SPL stablecoin (USDC)", () => {
  it("resolves SPL Token native multisigs and grades BBB", async () => {
    const { deps: d, evidence } = deps("usdc");
    const r = await rateToken(d, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
    expect(r.mintInfo.is2022).toBe(false);
    const mint = byType(r.powers, "mint").authority;
    expect(mint.kind).toBe("spl_multisig");
    expect(mint.threshold).toBe(2);
    expect(mint.members).toHaveLength(4);
    expect(mint.members!.every((m) => m.kind === "wallet")).toBe(true);
    expect(mint.ktc).toBe(2);
    expect(byType(r.powers, "freeze").authority.kind).toBe("spl_multisig");
    expect(r.grade).toBe("BBB");
    expect(r.ktc).toBe(2);
    // every node carries evidence that exists in the store
    for (const id of mint.evidence) expect(evidence.get(id)?.source).toBe("solana-rpc");
  });
});

describe("fixture: pump.fun token with authorities revoked", () => {
  it("grades AAA with QAMC = market cap", async () => {
    const { deps: d } = deps("fartcoin");
    const r = await rateToken(d, "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", {
      usd: 1_000_000,
      basis: "market_cap",
      evidenceId: "cg_test",
    });
    expect(r.powers.map((p) => p.authority.kind)).toEqual(["none", "none"]);
    expect(r.grade).toBe("AAA");
    expect(r.qamcUsd).toBe(1_000_000);
    expect(r.valueAtRiskUsd).toBe(0);
  });
});

describe("fixture: Token-2022 with permanent delegate (PYUSD)", () => {
  it("treats the permanent delegate as full control: C, QAMC 0", async () => {
    const { deps: d } = deps("pyusd");
    const r = await rateToken(d, "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", {
      usd: 100,
      basis: "market_cap",
      evidenceId: "cg_test",
    });
    expect(r.mintInfo.is2022).toBe(true);
    const pd = byType(r.powers, "permanent_delegate");
    expect(pd.authority.kind).toBe("wallet");
    expect(pd.weight).toBe(1);
    expect(byType(r.powers, "mint").authority.kind).toBe("spl_multisig");
    expect(byType(r.powers, "mint").authority.threshold).toBe(1);
    expect(r.grade).toBe("C");
    expect(r.worstPower).toBe("permanent_delegate");
    expect(r.qamcUsd).toBe(0);
    // busy mint: 30-day window can't be fully covered -> unknown, not "no change"
    expect(pd.changedRecently).not.toBe(true);
  });
});

describe("fixture: PDA mint authority (JitoSOL)", () => {
  it("infers the signing program and follows its upgrade authority", async () => {
    const { deps: d } = deps("jitosol");
    const r = await rateToken(d, "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn");
    const mint = byType(r.powers, "mint").authority;
    expect(mint.kind).toBe("pda");
    expect(mint.inferred).toBe(true);
    expect(mint.program).toBe("SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy");
    expect(mint.programAuthority?.kind).toBe("squads");
    expect(mint.programAuthority?.squadsVersion).toBe(3);
    const up = r.powers.filter((p) => p.type === "upgrade");
    expect(up).toHaveLength(1);
    expect(up[0]!.program).toBe("SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy");
    expect(r.grade).toBe("A");
    expect(r.ktc).toBeGreaterThanOrEqual(3);
  });
});

describe("fixture: DEX program with Squads v4 upgrade authority (Raydium AMM v4)", () => {
  it("finds the multisig by re-deriving the vault PDA", async () => {
    const { deps: d } = deps("raydium-amm-v4");
    const r = await rateProgram(d, "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
    const a = r.powers[0]!.authority;
    expect(a.kind).toBe("squads");
    expect(a.squadsVersion).toBe(4);
    expect(a.threshold).toBe(3);
    expect(a.address).toBe("FytDrVzDybM1TwFQPGb8qaxZR7dBCzNeqT3vtQsceZQK");
    const idx = [0, 1, 2, 3].find((i) => v4VaultPda(a.multisig!, i) === a.address);
    expect(idx).toBeDefined();
    expect(r.grade).toBe("A");
  });

  it("grade moves A -> AA only with time lock AND M protected keys", async () => {
    const { deps: d } = deps("raydium-amm-v4");
    const base = await rateProgram(d, "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
    const a = base.powers[0]!.authority;
    const keys = a.members!.slice(0, a.threshold).map((m) => m.address!);
    const { deps: d2 } = deps("raydium-amm-v4", new StaticRegistry(keys));
    const r = await rateProgram(d2, "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
    expect(r.powers[0]!.protected).toBe(true);
    expect(r.grade).toBe((a.timeLockSeconds ?? 0) > 0 ? "AA" : "A");
  });
});

describe("fixture: DEX program with Squads v3 upgrade authority (Phoenix)", () => {
  it("decodes the v3 multisig", async () => {
    const { deps: d } = deps("phoenix");
    const r = await rateProgram(d, "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY");
    const a = r.powers[0]!.authority;
    expect(a.kind).toBe("squads");
    expect(a.squadsVersion).toBe(3);
    expect(a.threshold).toBe(2);
    expect(a.members!.length).toBeGreaterThanOrEqual(2);
    expect(r.grade).toBe("BBB");
  });
});

it("Squads v4 program id matches the SDK", async () => {
  const squads = await import("@sqds/multisig");
  expect(squads.PROGRAM_ID.toBase58()).toBe(SQUADS_V4_PROGRAM_ID);
});
