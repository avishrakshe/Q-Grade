import { describe, expect, it } from "vitest";
import { gradeAsset, isProtected, powerGrade, qamc } from "../src/rating/grade";
import { EmptyRegistry, StaticRegistry, computeCommitment, SCHEME } from "../src/registry/client";
import { multisigKtc } from "../src/solana/classify";
import { POWER_WEIGHTS, type AuthorityNode, type Power, type PowerType } from "../src/types";

const none: AuthorityNode = { address: null, kind: "none", ktc: Infinity, evidence: [] };
const final: AuthorityNode = { address: null, kind: "final", ktc: Infinity, evidence: [] };
const wallet = (a: string): AuthorityNode => ({ address: a, kind: "wallet", ktc: 1, evidence: [] });
const unknown: AuthorityNode = { address: "X", kind: "unknown", ktc: null, evidence: [] };
function msig(m: number, keys: string[], timeLock = 0): AuthorityNode {
  const members = keys.map(wallet);
  return {
    address: "VAULT",
    kind: "squads",
    ktc: multisigKtc(m, members).ktc,
    evidence: [],
    threshold: m,
    members,
    timeLockSeconds: timeLock,
  };
}
function power(type: PowerType, authority: AuthorityNode, opts: Partial<Power> = {}): Power {
  return {
    type,
    weight: POWER_WEIGHTS[type],
    authority,
    reason: "test",
    changedRecently: null,
    protected: isProtected(authority, new EmptyRegistry()),
    ...opts,
  };
}

describe("powerGrade / gradeAsset (Section 6.4)", () => {
  it("AAA: no powers, or all none/final", () => {
    expect(gradeAsset([]).grade).toBe("AAA");
    expect(gradeAsset([power("mint", none), power("freeze", none), power("upgrade", final)]).grade).toBe("AAA");
  });
  it("AA: multisig KtC ≥ 3 with time lock and protected", () => {
    const a = msig(3, ["a", "b", "c", "d", "e"], 3600);
    const reg = new StaticRegistry(["a", "b", "c"]);
    expect(powerGrade(power("mint", a, { protected: isProtected(a, reg) }))).toBe("AA");
  });
  it("A: multisig KtC ≥ 3 without time lock, or not protected", () => {
    expect(powerGrade(power("mint", msig(3, ["a", "b", "c", "d", "e"])))).toBe("A");
    expect(powerGrade(power("mint", msig(3, ["a", "b", "c"], 3600)))).toBe("A"); // unprotected
  });
  it("BBB: multisig KtC = 2", () => {
    expect(powerGrade(power("upgrade", msig(2, ["a", "b", "c"])))).toBe("BBB");
  });
  it("BB / B / C by power type for a single key", () => {
    expect(powerGrade(power("freeze", wallet("k")))).toBe("BB");
    expect(powerGrade(power("mint", wallet("k")))).toBe("B");
    expect(powerGrade(power("upgrade", wallet("k")))).toBe("C");
    expect(powerGrade(power("permanent_delegate", wallet("k")))).toBe("C");
  });
  it("1-of-n multisig is a single key", () => {
    expect(powerGrade(power("mint", msig(1, ["a", "b", "c", "d", "e", "f"])))).toBe("B");
  });
  it("D: single-key upgrade/delegate that changed in the last 30 days", () => {
    expect(powerGrade(power("upgrade", wallet("k"), { changedRecently: true }))).toBe("D");
    expect(powerGrade(power("upgrade", wallet("k"), { changedRecently: null }))).toBe("C");
    expect(powerGrade(power("mint", wallet("k"), { changedRecently: true }))).toBe("B"); // D only for C-class powers
  });
  it("worst power wins", () => {
    const g = gradeAsset([power("mint", msig(2, ["a", "b"])), power("freeze", wallet("f"))]);
    expect(g.grade).toBe("BB");
    expect(g.worstPower).toBe("freeze");
    expect(g.ktc).toBe(1);
  });
  it("NR when a power is unresolved, unless something is already D", () => {
    expect(gradeAsset([power("mint", none), power("freeze", unknown)]).grade).toBe("NR");
    expect(gradeAsset([power("mint", unknown), power("upgrade", wallet("u"), { changedRecently: true })]).grade).toBe("D");
  });
});

describe("multisigKtc", () => {
  it("is the sum of the M cheapest members", () => {
    const nested = msig(2, ["x", "y"]); // costs 2
    expect(multisigKtc(2, [wallet("a"), nested, wallet("b")]).ktc).toBe(2);
    expect(multisigKtc(3, [wallet("a"), nested, wallet("b")]).ktc).toBe(4);
  });
  it("counts unresolved members as 1 and flags a lower bound", () => {
    expect(multisigKtc(2, [wallet("a"), unknown, wallet("b")])).toEqual({ ktc: 2, lowerBound: true });
  });
  it("none/final members are never the cheapest", () => {
    expect(multisigKtc(2, [none, wallet("a"), wallet("b")]).ktc).toBe(2);
  });
});

describe("protection", () => {
  it("needs at least M protected keys", () => {
    const a = msig(3, ["a", "b", "c", "d"]);
    expect(isProtected(a, new StaticRegistry(["a", "b"]))).toBe(false);
    expect(isProtected(a, new StaticRegistry(["a", "b", "d"]))).toBe(true);
  });
  it("PDA inherits from its program's upgrade authority", () => {
    const pda: AuthorityNode = { address: "P", kind: "pda", ktc: 1, evidence: [], program: "Prog", programAuthority: wallet("u") };
    expect(isProtected(pda, new StaticRegistry(["u"]))).toBe(true);
    expect(isProtected(pda, new EmptyRegistry())).toBe(false);
  });
});

describe("QAMC (Section 6.5)", () => {
  it("multiplies (1 − w·u) over unprotected powers", () => {
    const r = qamc(1000, [power("mint", wallet("m")), power("freeze", wallet("f"))]);
    expect(r.qamcUsd).toBeCloseTo(1000 * 0.4 * 0.6);
    expect(r.valueAtRiskUsd).toBeCloseTo(1000 - 240);
  });
  it("is 0 with an unprotected permanent delegate and full with only protected powers", () => {
    expect(qamc(500, [power("permanent_delegate", wallet("d"))]).qamcUsd).toBe(0);
    expect(qamc(500, [power("mint", none), power("upgrade", final)]).qamcUsd).toBe(500);
  });
  it("is null (NR) without a market cap or with an unresolved power", () => {
    expect(qamc(null, [power("mint", wallet("m"))])).toEqual({ qamcUsd: null, valueAtRiskUsd: null });
    expect(qamc(100, [power("mint", unknown)])).toEqual({ qamcUsd: null, valueAtRiskUsd: null });
  });
});

describe("registry commitment", () => {
  it("is order independent and sets the scheme bitmask", () => {
    const f = { scheme: SCHEME.falcon512, publicKey: new Uint8Array([1, 2]) };
    const m = { scheme: SCHEME.mlDsa44, publicKey: new Uint8Array([3]) };
    const a = computeCommitment([f, m]);
    const b = computeCommitment([m, f]);
    expect(a.commitment).toEqual(b.commitment);
    expect(a.schemes).toBe(3);
    expect(a.commitment.length).toBe(32);
  });
});
