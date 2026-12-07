import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { cg } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { clients } from "@/lib/clients";

export const metadata = { title: "SOL treasuries — Q-Grade" };

async function loadTreasuries() {
  "use cache";
  cacheLife("hours");
  try {
    const r = await cg.treasuriesSolana(clients().cg);
    return { data: r.data, evidenceId: r.evidenceId, fetchedAt: new Date().toISOString() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export default function TreasuriesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">Public companies holding SOL</h1>
        <p className="mt-5 max-w-3xl text-base text-muted">
          SOL itself has no mint, freeze or upgrade authority (grade <GradeBadge grade="AAA" size="sm" />). What these holdings depend on is
          the custody keys of each company or its custodian, which are not visible onchain. Under Solana&apos;s post-quantum plan, those
          holders need backup keys before 31 March 2027.
        </p>
      </div>
      <Suspense fallback={<Card>Loading CoinGecko treasury data…</Card>}>
        <TreasuryTable />
      </Suspense>
      <Attribution />
    </div>
  );
}

async function TreasuryTable() {
  const r = await loadTreasuries();
  if ("error" in r) return <Card>Treasury data unavailable: {r.error}</Card>;
  const rows = [...r.data.companies].sort((a, b) => (b.total_current_value_usd ?? 0) - (a.total_current_value_usd ?? 0));
  return (
    <Card className="overflow-x-auto">
      <p className="text-sm">
        {rows.length} companies hold{" "}
        <span className="font-semibold tabular-nums">{r.data.total_holdings?.toLocaleString("en-US") ?? "NR"} SOL</span> worth{" "}
        <Money usd={r.data.total_value_usd ?? null} className="font-semibold" />
        <Ev id={r.evidenceId} />
      </p>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-2">Company</th>
            <th>Country</th>
            <th className="text-right">SOL held</th>
            <th className="text-right">Current value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={`${c.name}-${c.symbol}`} className="border-t border-line">
              <td className="py-2">
                {c.name} <span className="text-xs text-muted">{c.symbol}</span>
              </td>
              <td className="text-muted">{c.country ?? "—"}</td>
              <td className="text-right tabular-nums">{c.total_holdings?.toLocaleString("en-US") ?? "NR"}</td>
              <td className="text-right tabular-nums">
                <Money usd={c.total_current_value_usd ?? null} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
