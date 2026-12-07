// pnpm reapply [file]  — re-apply the current exposed-value rules to an existing snapshot without refetching.
// Uses only data already recorded in the snapshot (CoinGecko figures + liquidity), so no number is invented:
//  - FDV without a market cap is dropped (usd → null, with a note) when it exceeds FDV_MAX_LIQUIDITY_MULTIPLE × liquidity
//  - tokens that came only from the megafilter need ≥ --min-reserve liquidity (default $25k) to stay in the universe
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FDV_MAX_LIQUIDITY_MULTIPLE, computeTotals, qamc, snapshotReplacer, snapshotReviver, type Snapshot } from "@q-grade/core";
import { findRepoRoot } from "@q-grade/core/node";

const argv = process.argv.slice(2);
const i = argv.indexOf("--min-reserve");
const minReserve = i >= 0 ? Number(argv[i + 1]) : 25_000;
const file = argv.find((a) => a.endsWith(".json")) ?? join(findRepoRoot(), "data", "snapshots", "latest.json");

const s = JSON.parse(readFileSync(file, "utf8"), snapshotReviver) as Snapshot;
const before = s.assets.length;
let fdvDropped = 0;
s.assets = s.assets.filter((a) => {
  if (a.assetType !== "token" || a.sources.some((x) => x !== "megafilter")) return true;
  return (a.cg?.reserveUsd ?? 0) >= minReserve;
});
for (const a of s.assets) {
  if (a.marketCap.basis !== "fdv" || a.marketCap.usd === null) continue;
  const reserve = a.cg?.reserveUsd ?? null;
  if (reserve === null || a.marketCap.usd > reserve * FDV_MAX_LIQUIDITY_MULTIPLE) {
    a.marketCap = {
      ...a.marketCap,
      usd: null,
      note: `FDV ${a.marketCap.usd.toExponential(2)} USD not credible against ${reserve === null ? "unknown" : reserve.toFixed(0)} USD liquidity`,
    };
    Object.assign(a, qamc(null, a.powers));
    fdvDropped++;
  }
}
s.assets.sort((a, b) => (b.valueAtRiskUsd ?? -1) - (a.valueAtRiskUsd ?? -1));
s.totals = computeTotals(s.assets);
s.notes = [...(s.notes ?? []), `Rules re-applied ${new Date().toISOString()}: ${before - s.assets.length} low-liquidity tokens removed, ${fdvDropped} non-credible FDVs set to unknown.`];
writeFileSync(file, JSON.stringify(s, snapshotReplacer, 2));
console.log(`${file}: ${before} → ${s.assets.length} assets; ${fdvDropped} FDVs set to unknown; at risk $${(s.totals.valueAtRiskUsd / 1e9).toFixed(2)}B of $${(s.totals.exposedValueUsd / 1e9).toFixed(2)}B`);
