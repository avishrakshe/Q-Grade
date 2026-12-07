import Link from "next/link";
import { Money } from "@/components/Currency";
import { Addr, Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { KIND_LABEL, ktcLabel } from "@/lib/format";

export const metadata = { title: "DEX programs — Q-Grade" };

export default function DexPage() {
  if (!snapshot) return <Card>No snapshot yet.</Card>;
  const programs = new Map(snapshot.assets.filter((a) => a.assetType === "program").map((a) => [a.asset, a]));
  const rows = [...snapshot.dexes].sort((a, b) => b.sampledLiquidityUsd - a.sampledLiquidityUsd);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">DEX programs</h1>
        <p className="mt-5 max-w-3xl text-base text-muted">
          Whoever holds a DEX program&apos;s upgrade authority can replace the code that custodies every pool on it. Liquidity is the sum of
          reserves over the CoinGecko pools we sampled for each dex, so it is a lower bound.
        </p>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-2">DEX</th>
              <th>Program</th>
              <th>Grade</th>
              <th>KtC</th>
              <th>Upgrade authority</th>
              <th className="text-right">Sampled liquidity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const p = programs.get(d.programId);
              const up = p?.powers.find((x) => x.type === "upgrade");
              return (
                <tr key={d.programId} className="border-t border-line">
                  <td className="py-2">
                    <Link href={`/asset/${d.programId}`} className="font-medium hover:underline">
                      {d.name}
                    </Link>
                    <div className="text-xs text-muted">{d.dexIds.join(", ")}</div>
                  </td>
                  <td>
                    <Addr a={d.programId} />
                    <Ev id={d.mappingEvidence[0]} />
                  </td>
                  <td>{p ? <GradeBadge grade={p.grade} size="sm" /> : <span className="text-muted">—</span>}</td>
                  <td className="font-mono">{ktcLabel(p?.ktc)}</td>
                  <td className="text-xs text-muted">
                    {up ? (
                      <>
                        {KIND_LABEL[up.authority.kind]}
                        {up.authority.threshold !== undefined && ` ${up.authority.threshold}-of-${up.authority.members?.length}`}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right tabular-nums">
                    <Money usd={d.sampledLiquidityUsd} />
                    <span className="ml-1 text-[10px] text-muted">{d.sampledPools} pools</span>
                    <Ev id={d.liquidityEvidence[0]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <Attribution />
    </div>
  );
}
