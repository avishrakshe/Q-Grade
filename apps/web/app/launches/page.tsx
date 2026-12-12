import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Money } from "@/components/Currency";
import { TokenLogo } from "@/components/TokenLogo";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { KIND_LABEL } from "@/lib/format";
import { latestLaunches } from "@/lib/launches";

export const metadata = { title: "New launches — Q-Grade" };

function age(iso: string | null, now: number) {
  if (!iso) return "—";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

async function Feed() {
  // graded live at request time (cached for minutes), never during the build
  await connection();
  const { launches, fetchedAt, error } = await latestLaunches();
  if (!launches.length) return <Card>No new launches could be graded right now (NR){error ? `: ${error.slice(0, 140)}` : ""}. Try again in a minute.</Card>;
  const now = Date.parse(fetchedAt);
  const live = launches.filter((l) => l.singleKeyMint).length;
  const freeze = launches.filter((l) => l.freezeHolder === "wallet").length;
  const clean = launches.filter((l) => l.grade === "AAA").length;
  return (
    <div className="space-y-6">
      <section className="grid overflow-hidden rounded-[28px] border border-line sm:grid-cols-3 sm:divide-x sm:divide-line">
        {[
          [`${live}/${launches.length}`, "can still be minted by one key", "text-bad"],
          [`${freeze}/${launches.length}`, "can be frozen by one key", "text-watch"],
          [`${clean}/${launches.length}`, "have every authority revoked (AAA)", "text-good"],
        ].map(([v, k, cls]) => (
          <div key={k} className="bg-panel/60 p-6">
            <p className={`display text-5xl tabular-nums ${cls}`}>{v}</p>
            <p className="mt-2 text-sm text-muted">{k}</p>
          </div>
        ))}
      </section>
      <Card className="!p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-[11px] text-faint">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-normal">Token</th>
                <th className="font-normal">Grade</th>
                <th className="font-normal">Mint authority</th>
                <th className="font-normal">Freeze authority</th>
                <th className="text-right font-normal">Liquidity</th>
                <th className="text-right font-normal">24h volume</th>
                <th className="px-5 text-right font-normal">Pool age</th>
              </tr>
            </thead>
            <tbody>
              {launches.map((l) => (
                <tr key={l.mint} className="border-t border-line transition-colors hover:bg-white/[0.025]">
                  <td className="px-5 py-2.5">
                    <Link href={`/asset/${l.mint}`} prefetch={false} className="group flex items-center gap-3">
                      <TokenLogo src={l.imageUrl} symbol={l.symbol} size={28} />
                      <span className="min-w-0">
                        <span className="block font-medium group-hover:text-accent">{l.symbol ?? l.mint.slice(0, 6)}</span>
                        <span className="block max-w-[14rem] truncate text-xs text-muted">{l.poolName} · {l.dex ?? "dex"}</span>
                      </span>
                    </Link>
                  </td>
                  <td><GradeBadge grade={l.grade} size="sm" /></td>
                  <td className={l.mintHolder === "wallet" ? "text-bad" : "text-muted"}>{KIND_LABEL[l.mintHolder] ?? l.mintHolder}</td>
                  <td className={l.freezeHolder === "wallet" ? "text-watch" : "text-muted"}>{KIND_LABEL[l.freezeHolder] ?? l.freezeHolder}</td>
                  <td className="text-right font-mono text-xs tabular-nums"><Money usd={l.reserveUsd} /><Ev id={l.evidence[0]} /></td>
                  <td className="text-right font-mono text-xs tabular-nums text-muted"><Money usd={l.volume24hUsd} /></td>
                  <td className="px-5 text-right font-mono text-xs tabular-nums">{age(l.createdAt, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-xs text-faint">
        Pools from CoinGecko <code>/onchain/pools/megafilter</code> (newest first, ≥ $5K liquidity), base tokens graded live from Solana RPC at{" "}
        {new Date(fetchedAt).toUTCString()}. Refreshes every few minutes.
      </p>
    </div>
  );
}

export default function LaunchesPage() {
  return (
    <div className="space-y-10">
      <div className="max-w-3xl">
        <p className="badge">
          <span className="badge-dot">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> Live
          </span>
          CoinGecko megafilter · Solana RPC
        </p>
        <h1 className="display rise mt-6 text-[clamp(3rem,7vw,6rem)]">New launches, graded on arrival</h1>
        <p className="mt-5 text-lg text-muted">
          The newest Solana pools, and whether a single Ed25519 key can still mint or freeze the token behind them. A key that can mint is
          the first thing a future quantum attacker would go for — and today, the first thing a rug pull uses.
        </p>
      </div>
      <Suspense fallback={<Card>Grading the newest pools from CoinGecko and Solana RPC…</Card>}>
        <Feed />
      </Suspense>
      <Attribution />
    </div>
  );
}
