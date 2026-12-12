// Quantum Exposure Report for any mint: snapshot rating when we have one, live rating otherwise,
// plus CoinGecko security, holder and pool data. Cached per mint for an hour.
import { cacheLife } from "next/cache";
import { exposureReport, type ExposureReport, type RatingInput } from "@q-grade/core";
import { clients, getLiveEvidence } from "./clients";
import { getAsset, getEvidence, snapshot } from "./data";
import { liveRating } from "./live";

export const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function reportFor(mint: string): Promise<ExposureReport | { error: string }> {
  "use cache";
  cacheLife("hours");
  try {
    const snap = getAsset(mint);
    let input: RatingInput;
    if (snap) {
      input = { ...snap, ratedAt: snapshot?.generatedAt ?? null, imageUrl: snap.cg?.imageUrl ?? null, coingeckoId: snap.cg?.coingeckoId ?? null };
    } else {
      const r = await liveRating(mint);
      if ("error" in r) return { error: r.error };
      input = r;
    }
    const c = clients();
    return await exposureReport({ cg: c.cg, now: new Date(), evidence: (id) => getEvidence(id) ?? getLiveEvidence(id) }, input);
  } catch (e) {
    cacheLife("minutes");
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
