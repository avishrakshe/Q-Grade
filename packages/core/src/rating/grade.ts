import type { RegistrySource } from "../registry/client";
import { effectiveTimeLock } from "../solana/classify";
import { GRADE_ORDER, type AuthorityNode, type Grade, type Power, type PowerType } from "../types";

/**
 * A power is protected if nobody holds it (none/final), or at least M of the keys behind it
 * have a registered post-quantum backup.
 */
export function isProtected(n: AuthorityNode, registry: RegistrySource): boolean {
  switch (n.kind) {
    case "none":
    case "final":
      return true;
    case "wallet":
      return n.address !== null && registry.isRegistered(n.address);
    case "spl_multisig":
    case "squads": {
      const m = n.threshold ?? Infinity;
      const ok = (n.members ?? []).filter((x) => isProtected(x, registry)).length;
      return ok >= m;
    }
    case "pda":
      return n.programAuthority ? isProtected(n.programAuthority, registry) : false;
    case "unknown":
      return false;
  }
}

/** Grade of a single power (Section 6.4). */
export function powerGrade(p: Power): Grade {
  const k = p.authority.ktc;
  if (k === null) return "NR";
  if (k === Infinity) return "AAA";
  if (k >= 3) return effectiveTimeLock(p.authority) > 0 && p.protected ? "AA" : "A";
  if (k === 2) return "BBB";
  // a single key
  switch (p.type) {
    case "freeze":
      return "BB";
    case "mint":
      return "B";
    case "upgrade":
    case "permanent_delegate":
      return p.changedRecently === true ? "D" : "C";
  }
}

const rank = (g: Grade) => GRADE_ORDER.indexOf(g);

export interface AssetGrade {
  grade: Grade;
  ktc: number | null;
  worstPower: PowerType | null;
  perPower: Grade[];
}

/**
 * Worst power wins. An unresolved power makes the asset NR unless a resolved power is already
 * at the bottom (D), since nothing unresolved could make it worse.
 */
export function gradeAsset(powers: Power[]): AssetGrade {
  const perPower = powers.map(powerGrade);
  if (powers.length === 0) return { grade: "AAA", ktc: Infinity, worstPower: null, perPower };

  let worstIdx = -1;
  perPower.forEach((g, i) => {
    if (g === "NR") return;
    if (
      worstIdx === -1 ||
      rank(g) > rank(perPower[worstIdx]!) ||
      (rank(g) === rank(perPower[worstIdx]!) && powers[i]!.weight > powers[worstIdx]!.weight)
    )
      worstIdx = i;
  });

  const hasNR = perPower.includes("NR");
  const resolvedWorst = worstIdx >= 0 ? perPower[worstIdx]! : null;
  if (hasNR && resolvedWorst !== "D") {
    const nrIdx = perPower.indexOf("NR");
    return { grade: "NR", ktc: null, worstPower: powers[nrIdx]!.type, perPower };
  }
  const ktcs = powers.map((p) => p.authority.ktc).filter((k): k is number => k !== null);
  return {
    grade: resolvedWorst ?? "AAA",
    ktc: ktcs.length ? Math.min(...ktcs) : null,
    worstPower: worstIdx >= 0 ? powers[worstIdx]!.type : null,
    perPower,
  };
}

/**
 * Quantum-Adjusted Market Cap — a stress test, not a price.
 * QAMC = marketCap × Π_p (1 − w_p × u_p), u_p = 1 if power p is unprotected.
 */
export function qamc(marketCapUsd: number | null, powers: Power[]): { qamcUsd: number | null; valueAtRiskUsd: number | null } {
  // unresolved authority or no market cap -> NR (we don't assume anything about the unknown)
  if (marketCapUsd === null || powers.some((p) => p.authority.ktc === null)) return { qamcUsd: null, valueAtRiskUsd: null };
  const factor = powers.reduce((f, p) => f * (1 - p.weight * (p.protected ? 0 : 1)), 1);
  const q = Math.max(0, marketCapUsd * factor);
  return { qamcUsd: q, valueAtRiskUsd: marketCapUsd - q };
}
