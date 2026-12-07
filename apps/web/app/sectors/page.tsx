import Link from "next/link";
import { GRADES, type SnapshotAsset } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { TokenLogo } from "@/components/TokenLogo";
import { Attribution, Card, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { BAND_COLOR, band } from "@/lib/format";

export const metadata = { title: "Sectors — Q-Grade" };

const SECTORS: { id: string; name: string; match: (a: SnapshotAsset) => boolean; blurb: string }[] = [
  { id: "stablecoin", name: "Stablecoins", match: (a) => a.sources.includes("stablecoin"), blurb: "CoinGecko stablecoins category, Solana mints." },
  { id: "xstocks", name: "Tokenized stocks", match: (a) => a.sources.includes("xstock"), blurb: "CoinGecko xStocks ecosystem, Solana mints." },
  { id: "long-tail", name: "Long tail (by DEX volume)", match: (a) => a.assetType === "token" && a.sources.length === 1 && a.sources[0] === "megafilter", blurb: "Tokens found through CoinGecko onchain pools ranked by 24h volume." },
  { id: "dex", name: "DEX programs", match: (a) => a.assetType === "program", blurb: "Programs behind the pools CoinGecko indexes." },
];

export default function SectorsPage() {
  if (!snapshot) return <Card>No snapshot yet.</Card>;
  return (
    <div className="space-y-6">
      <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">Sectors</h1>
      <div className="grid gap-6 md:grid-cols-2">
        {SECTORS.map((s) => {
          const list = snapshot!.assets.filter(s.match);
          const exposed = list.reduce((t, a) => t + (a.marketCap.usd ?? 0), 0);
          const atRisk = list.reduce((t, a) => t + (a.valueAtRiskUsd ?? 0), 0);
          const unresolved = list.filter((a) => a.valueAtRiskUsd === null).length;
          const counts = GRADES.map((g) => [g, list.filter((a) => a.grade === g).length] as const).filter(([, n]) => n > 0);
          const top = [...list].sort((a, b) => (b.valueAtRiskUsd ?? 0) - (a.valueAtRiskUsd ?? 0)).slice(0, 5);
          return (
            <Card key={s.id} className="reveal">
              <h2 className="display text-3xl">{s.name}</h2>
              <p className="text-xs text-muted">{s.blurb}</p>
              <p className="mt-3 text-sm">
                {list.length} assets
                {s.id !== "dex" &&
                  (unresolved === list.length ? (
                    <>
                      {" "}
                      · <Money usd={exposed} /> exposed; at-risk value <span className="text-nr">not resolved (NR)</span>
                    </>
                  ) : (
                    <>
                      {" "}
                      · <Money usd={atRisk} className="text-bad" /> of <Money usd={exposed} /> depends on keys with no PQ backup
                      {unresolved > 0 && <span className="text-nr"> · {unresolved} without a resolved value, not counted</span>}
                    </>
                  ))}
              </p>
              {/* stacked share of assets per grade, labelled below — colour is never the only cue */}
              <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded" role="img" aria-label={counts.map(([g, n]) => `${g} ${n}`).join(", ")}>
                {counts.map(([g, n]) => (
                  <div key={g} style={{ flexGrow: n, background: BAND_COLOR[band(g)] }} title={`${g}: ${n}`} />
                ))}
              </div>
              <p className="mt-1 font-mono text-[11px] text-muted">{counts.map(([g, n]) => `${g} ${n}`).join(" · ")}</p>
              <ul className="mt-4 space-y-2 text-sm">
                {top.map((a) => (
                  <li key={a.asset} className="flex items-center gap-2.5">
                    <TokenLogo src={a.cg?.imageUrl} symbol={a.symbol} size={24} />
                    <GradeBadge grade={a.grade} size="sm" />
                    <Link href={`/asset/${a.asset}`} className="hover:underline">
                      {a.symbol ?? a.name}
                    </Link>
                    <span className="ml-auto tabular-nums text-muted">
                      <Money usd={a.valueAtRiskUsd} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      <Attribution />
    </div>
  );
}
