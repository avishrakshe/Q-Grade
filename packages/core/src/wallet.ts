import type { CgClient } from "./cg/client";
import { tokenPrice } from "./cg/endpoints";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "./constants";
import type { SnapshotAsset } from "./snapshot";
import type { SolanaReader } from "./solana/rpc";
import { GRADE_ORDER, type EvidenceId, type Grade, type Power } from "./types";

export const NATIVE_SOL = "So11111111111111111111111111111111111111112";

export interface WalletHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  grade: Grade;
  /** share of value that depends on unprotected keys under the QAMC stress test */
  atRiskShare: number | null;
  valueAtRiskUsd: number | null;
  ratedFrom: "snapshot" | "live" | "native" | "unrated";
  evidence: EvidenceId[];
}

export interface WalletReport {
  address: string;
  holdings: WalletHolding[];
  totalValueUsd: number;
  valueAtRiskUsd: number;
  unratedValueUsd: number;
  droppedDust: number;
  evidence: EvidenceId[];
}

/** 1 − Π(1 − w·u): the at-risk share used by QAMC; null if any power is unresolved. */
export function atRiskShare(powers: Pick<Power, "weight" | "protected" | "authority">[]): number | null {
  if (powers.some((p) => p.authority.ktc === null)) return null;
  return 1 - powers.reduce((f, p) => f * (1 - p.weight * (p.protected ? 0 : 1)), 1);
}

export interface WalletDeps {
  reader: SolanaReader;
  cg: CgClient;
  lookup: (mint: string) => SnapshotAsset | undefined;
  /** live rating for mints not in the snapshot (bounded by maxLive) */
  rateLive?: (mint: string) => Promise<{ grade: Grade; powers: Power[] } | null>;
  maxLive?: number;
  dustUsd?: number;
}

export async function checkWallet(deps: WalletDeps, address: string): Promise<WalletReport> {
  const [bal, legacy, t22] = await Promise.all([
    deps.reader.getBalance(address),
    deps.reader.getTokenAccountsByOwner(address, TOKEN_PROGRAM_ID),
    deps.reader.getTokenAccountsByOwner(address, TOKEN_2022_PROGRAM_ID),
  ]);
  const evidence = [bal.evidenceId, legacy.evidenceId, t22.evidenceId];

  const amounts = new Map<string, number>();
  if (bal.lamports > 0) amounts.set(NATIVE_SOL, bal.lamports / 1e9);
  for (const a of [...legacy.accounts, ...t22.accounts]) {
    if (!(a.uiAmount > 0)) continue;
    amounts.set(a.mint, (amounts.get(a.mint) ?? 0) + a.uiAmount);
  }
  const prices = amounts.size ? await tokenPrice(deps.cg, [...amounts.keys()]) : new Map();

  const dust = deps.dustUsd ?? 1;
  let dropped = 0;
  let live = 0;
  const holdings: WalletHolding[] = [];
  for (const [mint, amount] of amounts) {
    const p = prices.get(mint);
    const priceUsd = p?.usd ?? null;
    const valueUsd = priceUsd === null ? null : amount * priceUsd;
    if (valueUsd === null || valueUsd < dust) {
      dropped++;
      continue;
    }
    const ev = p ? [p.evidenceId] : [];
    const snap = deps.lookup(mint);
    let grade: Grade = "NR";
    let share: number | null = null;
    let ratedFrom: WalletHolding["ratedFrom"] = "unrated";
    if (mint === NATIVE_SOL) {
      grade = "AAA";
      share = 0;
      ratedFrom = "native";
    } else if (snap) {
      grade = snap.grade;
      share = snap.grade === "NR" ? null : atRiskShare(snap.powers);
      ratedFrom = "snapshot";
    } else if (deps.rateLive && live < (deps.maxLive ?? 8)) {
      live++;
      const r = await deps.rateLive(mint).catch(() => null);
      if (r) {
        grade = r.grade;
        share = r.grade === "NR" ? null : atRiskShare(r.powers);
        ratedFrom = "live";
      }
    }
    holdings.push({
      mint,
      symbol: snap?.symbol ?? (mint === NATIVE_SOL ? "SOL" : null),
      name: snap?.name ?? (mint === NATIVE_SOL ? "Solana (native)" : null),
      amount,
      priceUsd,
      valueUsd,
      grade,
      atRiskShare: share,
      valueAtRiskUsd: share === null ? null : valueUsd * share,
      ratedFrom,
      evidence: ev,
    });
  }

  const rank = (g: Grade) => (g === "NR" ? -1 : GRADE_ORDER.indexOf(g));
  holdings.sort((a, b) => rank(b.grade) - rank(a.grade) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return {
    address,
    holdings,
    totalValueUsd: holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0),
    valueAtRiskUsd: holdings.reduce((s, h) => s + (h.valueAtRiskUsd ?? 0), 0),
    unratedValueUsd: holdings.filter((h) => h.atRiskShare === null).reduce((s, h) => s + (h.valueUsd ?? 0), 0),
    droppedDust: dropped,
    evidence,
  };
}
