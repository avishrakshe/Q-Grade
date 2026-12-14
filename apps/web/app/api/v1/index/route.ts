import type { SnapshotAsset } from "@q-grade/core";
import { snapshot } from "@/lib/data";

// Small summary of the Q-Grade index for mobile home screens (the full /api/snapshot is ~1 MB).

const ATTRIBUTION = "Market data provided by CoinGecko (coingecko.com); authorities read from Solana mainnet RPC.";

function row(a: SnapshotAsset) {
  return {
    mint: a.asset,
    symbol: a.symbol ?? a.cg?.symbol ?? null,
    name: a.name ?? a.cg?.name ?? null,
    imageUrl: a.cg?.imageUrl ?? null,
    grade: a.grade,
    keysToCompromise: a.ktc,
    worstPower: a.worstPower,
    marketCapUsd: a.marketCap.usd,
    valueAtRiskUsd: a.valueAtRiskUsd,
  };
}

const byCap = (x: SnapshotAsset, y: SnapshotAsset) => (y.marketCap.usd ?? 0) - (x.marketCap.usd ?? 0);

export async function GET() {
  if (!snapshot) return Response.json({ error: "no snapshot" }, { status: 404 });
  const tokens = snapshot.assets.filter((a) => a.assetType === "token" && a.marketCap.usd !== null && (a.symbol || a.cg?.symbol));
  const pick = (grades: string[], n: number) => tokens.filter((a) => grades.includes(a.grade)).sort(byCap).slice(0, n).map(row);
  const t = snapshot.totals;
  const singleKey = t.byGrade.BB + t.byGrade.B + t.byGrade.C + t.byGrade.D;

  return Response.json(
    {
      generatedAt: snapshot.generatedAt,
      registryDeadline: snapshot.deadline,
      totals: {
        assets: t.assets,
        rated: t.rated,
        notRated: t.nr,
        singleKey,
        exposedValueUsd: t.exposedValueUsd,
        valueAtRiskUsd: t.valueAtRiskUsd,
        byGrade: t.byGrade,
      },
      /** biggest tokens that one key (or a freeze-only key) can take over */
      exposed: pick(["B", "C", "D", "BB"], 10),
      /** biggest tokens behind two keys */
      shared: pick(["BBB"], 6),
      /** biggest tokens with no authority left, or a 3+ multisig */
      safest: pick(["AAA", "AA", "A"], 10),
      attribution: ATTRIBUTION,
    },
    { headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" } },
  );
}
