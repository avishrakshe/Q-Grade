import type { Grade, PowerType } from "@q-grade/core";
import { getAsset } from "./data";
import { liveRating } from "./live";

export const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The small summary shown on share images and Blinks. Every value is from the snapshot or a live, evidence-backed lookup. */
export interface RatingSummary {
  mint: string;
  symbol: string | null;
  name: string | null;
  grade: Grade;
  ktc: number | null;
  worstPower: PowerType | null;
  marketCapUsd: number | null;
  valueAtRiskUsd: number | null;
  source: "snapshot" | "live";
}

export async function ratingSummary(mint: string): Promise<RatingSummary | { error: string }> {
  if (!BASE58.test(mint)) return { error: "not a Solana address" };
  const s = getAsset(mint);
  if (s)
    return {
      mint,
      symbol: s.symbol,
      name: s.name,
      grade: s.grade,
      ktc: s.ktc,
      worstPower: s.worstPower,
      marketCapUsd: s.marketCap.usd,
      valueAtRiskUsd: s.valueAtRiskUsd,
      source: "snapshot",
    };
  const r = await liveRating(mint);
  if ("error" in r) return { error: r.error };
  return {
    mint,
    symbol: r.symbol,
    name: r.name,
    grade: r.grade,
    ktc: r.ktc,
    worstPower: r.worstPower,
    marketCapUsd: r.marketCap.usd,
    valueAtRiskUsd: r.valueAtRiskUsd,
    source: "live",
  };
}

export const appUrl = (req?: Request) =>
  process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") || (req ? new URL(req.url).origin : "http://localhost:3000");
