import Link from "next/link";
import { Suspense } from "react";
import type { AssetRating, MintInfo, Power, SnapshotAsset } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { PowerTable } from "@/components/PowerTable";
import { PriceChart } from "@/components/PriceChart";
import { TokenLogo } from "@/components/TokenLogo";
import { Tilt } from "@/components/Tilt";
import { Addr, Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { getAsset, snapshot } from "@/lib/data";
import { POWER_LABEL, ktcLabel } from "@/lib/format";
import { liveRating } from "@/lib/live";
import { chartFor } from "@/lib/market";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function generateStaticParams() {
  // prerender the most exposed assets; everything else renders on demand
  return (snapshot?.assets ?? []).slice(0, 40).map((a) => ({ mint: a.asset }));
}

export default function AssetPage({ params }: PageProps<"/asset/[mint]">) {
  return (
    <Suspense fallback={<Card>Resolving the chain of control… (live lookups on the public RPC can take a minute)</Card>}>
      {params.then(({ mint }) => (
        <AssetView mint={mint} />
      ))}
    </Suspense>
  );
}

type View = (AssetRating | SnapshotAsset) & {
  symbol: string | null;
  name: string | null;
  token?: Omit<MintInfo, "mint"> | null;
  mintInfo?: MintInfo;
  crossCheck?: string[];
};

async function AssetView({ mint }: { mint: string }) {
  if (!BASE58.test(mint)) return <Card>Not a Solana address.</Card>;
  const snap = getAsset(mint);
  let a: View;
  let source: "snapshot" | "live";
  if (snap) {
    a = snap;
    source = "snapshot";
  } else {
    const r = await liveRating(mint);
    if ("error" in r) return <Card>Could not rate {mint}: {r.error}</Card>;
    a = r;
    source = "live";
  }
  const token = a.token ?? a.mintInfo ?? null;
  const share = a.marketCap.usd && a.qamcUsd !== null ? (a.qamcUsd / a.marketCap.usd) * 100 : null;
  const blink = `https://dial.to/?action=solana-action:${encodeURIComponent(`${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/actions/grade?mint=${mint}`)}`;

  return (
    <div className="space-y-6">
      <div className="grid items-center gap-8 lg:grid-cols-[auto_1fr_auto]">
        <Tilt max={14} className="rounded-3xl">
          <div className="panel flex min-w-[18rem] items-center justify-center rounded-3xl px-10 pb-4 pt-8">
            <GradeBadge grade={a.grade} size="hero" />
          </div>
        </Tilt>
        <div className="min-w-0">
          <p className="badge">
            <span className="badge-dot">{a.assetType === "program" ? "Program" : "Token"}</span> Q-Grade rating
          </p>
          <h1 className="display rise mt-5 flex items-center gap-4 break-words text-[clamp(3rem,7vw,6rem)]">
            {"cg" in a && a.cg?.imageUrl && <TokenLogo src={a.cg.imageUrl} symbol={a.symbol} size={72} className="shrink-0" />}
            <span className="min-w-0">{a.symbol ?? (a.assetType === "program" ? a.name ?? "Program" : "Token")}</span>
          </h1>
          {a.symbol && a.name && <p className="mt-2 text-2xl text-muted">{a.name}</p>}
          <p className="mt-4 text-sm">
            <Addr a={mint} n={8} /> · {a.assetType === "program" ? "program" : token?.is2022 ? "Token-2022" : "SPL Token"} ·{" "}
            <span className="text-muted">{source === "snapshot" ? `snapshot ${snapshot?.generatedAt.slice(0, 10)}` : "live lookup"}</span>
          </p>
          <p className="mt-3 text-lg text-muted">
            Keys to compromise <span className="display ml-1 text-4xl text-fg">{ktcLabel(a.ktc)}</span>
            {a.worstPower && (
              <>
                {" "}
                · worst path: <span className="text-fg">{POWER_LABEL[a.worstPower]}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <a href={blink} target="_blank" rel="noreferrer" className="btn-ghost">
            Share as Blink
          </a>
        </div>
      </div>

      {a.assetType === "token" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs text-muted">
              Exposed value {a.marketCap.basis === "solana_supply" ? "(Solana supply × price)" : a.marketCap.basis === "fdv" ? "(FDV)" : "(market cap)"}
            </p>
            <p className="display mt-3 text-6xl tabular-nums">
              <Money usd={a.marketCap.usd} />
              <Ev id={a.marketCap.evidenceId} />
            </p>
          </Card>
          <Card>
            <p className="text-xs text-muted">Quantum-adjusted (QAMC, stress test)</p>
            <p className="display mt-3 text-6xl tabular-nums">
              <Money usd={a.qamcUsd} />
            </p>
            {share !== null && <p className="text-xs text-muted">{share.toFixed(0)}% of exposed value</p>}
          </Card>
          <Card>
            <p className="text-xs text-muted">Value at quantum risk</p>
            <p className="display mt-3 text-6xl tabular-nums text-bad">
              <Money usd={a.valueAtRiskUsd} />
            </p>
          </Card>
        </div>
      )}

      {"cg" in a && a.cg?.coingeckoId && (
        <Card>
          <h2 className="display text-3xl">Market history</h2>
          <p className="mt-1 text-sm text-muted">CoinGecko /coins/{a.cg.coingeckoId}/market_chart · global figures, not only the Solana supply</p>
          <div className="mt-5">
            <Suspense fallback={<p className="text-sm text-muted">Loading CoinGecko history…</p>}>
              <History id={a.cg.coingeckoId} />
            </Suspense>
          </div>
        </Card>
      )}

      {!!a.crossCheck?.length && (
        <Card className="border-watch/50">
          <p className="text-sm font-medium">CoinGecko vs onchain</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted">
            {a.crossCheck.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="display mb-6 text-4xl">Powers and chain of control</h2>
        <PowerTable powers={a.powers as Power[]} />
      </Card>

      {token && (
        <Card>
          <h2 className="display text-4xl">Mint</h2>
          <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <dt className="text-muted">Token program</dt>
            <dd>
              <Addr a={token.program} /> <Ev id={token.evidenceId} />
            </dd>
            <dt className="text-muted">Supply (raw) / decimals</dt>
            <dd className="font-mono">
              {token.supply} / {token.decimals}
            </dd>
            {token.transferHookProgram && (
              <>
                <dt className="text-muted">Transfer hook program</dt>
                <dd>
                  <Addr a={token.transferHookProgram} />
                </dd>
              </>
            )}
            {Object.entries(token.otherAuthorities).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v ? <Addr a={v} /> : <span className="text-muted">none</span>}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      <div className="flex items-center justify-between text-xs text-muted">
        <Link href="/method" className="underline decoration-dotted">
          How grades are computed
        </Link>
        <Attribution />
      </div>
    </div>
  );
}

async function History({ id }: { id: string }) {
  const r = await chartFor(id, 90);
  if ("error" in r) return <p className="text-sm text-muted">CoinGecko history unavailable (NR): {r.error.slice(0, 120)}</p>;
  return <PriceChart t={r.t} price={r.price} marketCap={r.marketCap} evidenceHref={`/evidence/${r.evidenceId}`} />;
}