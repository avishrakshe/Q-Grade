import type { AssetRating, Evidence, Grade, MarketCap, MintInfo, PowerType } from "./types";

/** JSON can't hold Infinity: KtC ∞ is written as "inf". */
export function snapshotReplacer(_k: string, v: unknown): unknown {
  return v === Infinity ? "inf" : v;
}
export function snapshotReviver(k: string, v: unknown): unknown {
  return k === "ktc" && v === "inf" ? Infinity : v;
}

export type AssetSource = "stablecoin" | "xstock" | "megafilter" | "dex-program" | "fixture";

export interface CgTokenMeta {
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coingeckoId: string | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  reserveUsd: number | null;
  gtScore: number | null;
  holders: number | null;
  categories: string[];
  /** CoinGecko's own "yes"/"no" authority flags, cross-checked against RPC */
  cgMintAuthority: string | null;
  cgFreezeAuthority: string | null;
  evidence: string[];
}

export interface SnapshotAsset extends Omit<AssetRating, "ratedAt"> {
  name: string | null;
  symbol: string | null;
  sources: AssetSource[];
  cg: CgTokenMeta | null;
  token: Omit<MintInfo, "mint"> | null;
  /** RPC vs CoinGecko flag disagreements, shown in the UI */
  crossCheck: string[];
  error?: string;
}

export interface DexEntry {
  name: string;
  programId: string;
  dexIds: string[];
  /** sum of reserve_in_usd over sampled CoinGecko pools for these dex ids */
  sampledLiquidityUsd: number;
  sampledPools: number;
  liquidityEvidence: string[];
  /** how the dex_id -> program link was established */
  mappingEvidence: string[];
}

export interface SnapshotTotals {
  assets: number;
  rated: number;
  nr: number;
  exposedValueUsd: number;
  qamcUsd: number;
  valueAtRiskUsd: number;
  byGrade: Record<Grade, number>;
  valueByGrade: Record<Grade, number>;
}

export interface Snapshot {
  version: 1;
  generatedAt: string;
  network: "solana-mainnet";
  deadline: string;
  registry: string;
  fx: { usdInr: number; evidenceId: string } | null;
  totals: SnapshotTotals;
  assets: SnapshotAsset[];
  dexes: DexEntry[];
  notes: string[];
}

export const GRADES: Grade[] = ["AAA", "AA", "A", "BBB", "BB", "B", "C", "D", "NR"];

export function computeTotals(assets: SnapshotAsset[]): SnapshotTotals {
  const byGrade = Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>;
  const valueByGrade = Object.fromEntries(GRADES.map((g) => [g, 0])) as Record<Grade, number>;
  let exposed = 0;
  let q = 0;
  let risk = 0;
  for (const a of assets) {
    byGrade[a.grade]++;
    if (a.assetType !== "token" || a.marketCap.usd === null) continue;
    valueByGrade[a.grade] += a.marketCap.usd;
    if (a.qamcUsd === null || a.valueAtRiskUsd === null) continue;
    exposed += a.marketCap.usd;
    q += a.qamcUsd;
    risk += a.valueAtRiskUsd;
  }
  return {
    assets: assets.length,
    rated: assets.length - byGrade.NR,
    nr: byGrade.NR,
    exposedValueUsd: exposed,
    qamcUsd: q,
    valueAtRiskUsd: risk,
    byGrade,
    valueByGrade,
  };
}

export type { Evidence, MarketCap, PowerType };
