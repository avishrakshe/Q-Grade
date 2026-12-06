import Link from "next/link";
import { Countdown } from "@/components/Countdown";
import { Money } from "@/components/Currency";
import { GradeDistribution } from "@/components/GradeDistribution";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { POWER_LABEL, ktcLabel } from "@/lib/format";

const BASIS: Record<string, string> = { market_cap: "mcap", fdv: "FDV", solana_supply: "Solana supply" };

export default function Home() {
  if (!snapshot)
    return (
      <Card>
        <h1 className="text-xl font-semibold">No snapshot yet</h1>
        <p className="mt-2 text-muted">
          Run <code className="font-mono">pnpm scan</code> at the repo root to build <code className="font-mono">data/snapshots/latest.json</code>.
        </p>
      </Card>
    );
  const t = snapshot.totals;
  const top = snapshot.assets.filter((a) => a.assetType === "token" && (a.valueAtRiskUsd ?? 0) > 0).slice(0, 20);
  const share = t.exposedValueUsd ? (t.valueAtRiskUsd / t.exposedValueUsd) * 100 : null;

  return (
    <div className="space-y-8">
      <section className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <Card>
          <p className="text-sm text-muted">Value on Solana that depends on keys with no post-quantum backup</p>
          <p className="mt-2 text-5xl font-semibold tracking-tight tabular-nums">
            <Money usd={t.valueAtRiskUsd} />
          </p>
          <p className="mt-2 text-sm text-muted">
            of <Money usd={t.exposedValueUsd} className="text-fg" /> rated across {t.rated} assets
            {share !== null && <> ({share.toFixed(1)}%)</>}. QAMC stress test; {t.nr} assets NR.
          </p>
        </Card>
        <Card>
          <p className="text-sm text-muted">Solana post-quantum asset protection target</p>
          <p className="mt-2 text-2xl font-semibold">31 Mar 2027</p>
          <p className="mt-1 text-lg">
            <Countdown deadline={snapshot.deadline} />
          </p>
          <p className="mt-2 text-xs text-muted">
            Holders get backup keys; authority keys behind tokens and protocols are not covered. That gap is what Q-Grade tracks.
          </p>
        </Card>
      </section>

      <section className="grid gap-6 md:grid-cols-[1fr_2fr]">
        <Card>
          <h2 className="font-semibold">Grade distribution</h2>
          <p className="mb-4 text-xs text-muted">Assets per grade. Hover a bar for the value it covers.</p>
          <GradeDistribution totals={t} />
        </Card>
        <Card className="overflow-x-auto">
          <h2 className="font-semibold">Top 20 by value at quantum risk</h2>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-2">Asset</th>
                <th>Grade</th>
                <th>KtC</th>
                <th>Worst power</th>
                <th className="text-right">Exposed</th>
                <th className="text-right">At risk</th>
              </tr>
            </thead>
            <tbody>
              {top.map((a) => (
                <tr key={a.asset} className="border-t border-line">
                  <td className="py-2">
                    <Link href={`/asset/${a.asset}`} className="hover:underline">
                      <span className="font-medium">{a.symbol ?? "—"}</span>{" "}
                      <span className="text-xs text-muted">{a.name}</span>
                    </Link>
                  </td>
                  <td>
                    <GradeBadge grade={a.grade} size="sm" />
                  </td>
                  <td className="font-mono">{ktcLabel(a.ktc)}</td>
                  <td className="text-xs text-muted">{a.worstPower ? POWER_LABEL[a.worstPower] : "—"}</td>
                  <td className="text-right tabular-nums">
                    <Money usd={a.marketCap.usd} />
                    <span className="ml-1 text-[10px] text-muted">{a.marketCap.basis ? BASIS[a.marketCap.basis] : ""}</span>
                    <Ev id={a.marketCap.evidenceId} />
                  </td>
                  <td className="text-right tabular-nums">
                    <Money usd={a.valueAtRiskUsd} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          Snapshot {new Date(snapshot.generatedAt).toUTCString()} · {snapshot.totals.assets} assets · registry: {snapshot.registry}
        </span>
        <Attribution />
      </section>
    </div>
  );
}
