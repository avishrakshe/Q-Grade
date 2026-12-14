import Link from "next/link";
import { Suspense } from "react";
import { GRADES, type AuthorityNode, type SnapshotAsset } from "@q-grade/core";
import { Countdown } from "@/components/Countdown";
import { Money } from "@/components/Currency";
import { ExposureSphere, type SpherePoint } from "@/components/ExposureSphere";
import { IndexTable, type IndexRow } from "@/components/IndexTable";
import { Kinetic } from "@/components/Kinetic";
import { Tilt } from "@/components/Tilt";
import { TokenLogo } from "@/components/TokenLogo";
import { Attribution, Card, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { BAND_COLOR, BAND_LABEL, band, type Band } from "@/lib/format";
import { marketsFor } from "@/lib/market";

function sectorsOf(a: SnapshotAsset): string[] {
  const s: string[] = [];
  if (a.sources.includes("stablecoin")) s.push("stablecoin");
  if (a.sources.includes("xstock")) s.push("xstock");
  if (a.assetType === "token" && a.sources.length === 1 && a.sources[0] === "megafilter") s.push("long-tail");
  if (a.assetType === "program") s.push("program");
  return s;
}

function toRow(a: SnapshotAsset): IndexRow {
  return {
    asset: a.asset,
    symbol: a.symbol,
    name: a.name,
    logo: a.cg?.imageUrl ?? null,
    grade: a.grade,
    ktc: a.ktc,
    worstPower: a.worstPower,
    exposed: a.marketCap.usd,
    basis: a.marketCap.basis,
    atRisk: a.valueAtRiskUsd,
    sectors: sectorsOf(a),
  };
}

/** Rows + CoinGecko 7-day sparklines (one cached /coins/markets call per 250 ids). */
async function IndexWithMarkets({ assets }: { assets: SnapshotAsset[] }) {
  const ids = assets.map((a) => a.cg?.coingeckoId).filter((x): x is string => !!x);
  const { rows } = await marketsFor(ids);
  const data = assets.map((a) => {
    const m = a.cg?.coingeckoId ? rows[a.cg.coingeckoId] : undefined;
    return { ...toRow(a), spark: m?.spark, change7d: m?.change7d ?? null };
  });
  return <IndexTable rows={data} />;
}

function firstSquads(a: SnapshotAsset): AuthorityNode | null {
  const walk = (n: AuthorityNode | undefined): AuthorityNode | null => {
    if (!n) return null;
    if (n.kind === "squads" && n.threshold) return n;
    return walk(n.programAuthority) ?? n.members?.map(walk).find(Boolean) ?? null;
  };
  for (const p of a.powers) {
    const hit = walk(p.authority);
    if (hit) return hit;
  }
  return null;
}

export default function Home() {
  if (!snapshot)
    return (
      <Card>
        <h1 className="display text-5xl">No snapshot yet</h1>
        <p className="mt-4 text-muted">
          Run <code className="font-mono">pnpm scan</code> at the repo root to build <code className="font-mono">data/snapshots/latest.json</code>.
        </p>
      </Card>
    );
  const t = snapshot.totals;
  const tokens = snapshot.assets.filter((a) => a.assetType === "token");
  const ranked = tokens.filter((a) => (a.valueAtRiskUsd ?? 0) > 0).sort((a, b) => (b.valueAtRiskUsd ?? 0) - (a.valueAtRiskUsd ?? 0));
  const share = t.exposedValueUsd ? (t.valueAtRiskUsd / t.exposedValueUsd) * 100 : null;
  const qamcTotal = snapshot.assets.reduce((s, a) => s + (a.qamcUsd ?? 0), 0);
  const sphere: SpherePoint[] = snapshot.assets.map((a) => ({ mint: a.asset, label: a.symbol ?? a.name ?? a.asset.slice(0, 6), grade: a.grade, valueUsd: a.marketCap.usd }));
  const logos = [...tokens].filter((a) => a.cg?.imageUrl).sort((a, b) => (b.marketCap.usd ?? 0) - (a.marketCap.usd ?? 0)).slice(0, 24);
  const multisigAsset = tokens.filter((a) => a.grade === "A").sort((a, b) => (b.marketCap.usd ?? 0) - (a.marketCap.usd ?? 0)).find((a) => firstSquads(a));
  const ms = multisigAsset ? firstSquads(multisigAsset) : null;
  const xstocks = tokens.filter((a) => a.sources.includes("xstock"));
  const xsGrades = GRADES.map((g) => [g, xstocks.filter((a) => a.grade === g).length] as const).filter(([, n]) => n > 0);
  const xsSingleMint = xstocks.filter((a) => a.powers.some((p) => p.type === "mint" && p.authority.kind === "wallet")).length;
  // tokens where at least one power sits with a bare keypair: one Ed25519 key, no rotation path
  const singleKey = tokens.filter((a) => a.powers.some((p) => p.authority.kind === "wallet"));
  const singleKeyValue = singleKey.reduce((s, a) => s + (a.marketCap.usd ?? 0), 0);
  const totalByBand = (["good", "watch", "bad", "nr"] as Band[]).map((b) => [b, GRADES.filter((g) => band(g) === b).reduce((s, g) => s + t.byGrade[g], 0)] as const);

  return (
    <div className="space-y-32">
      {/* ── hero ─────────────────────────────────────────── */}
      <section className="relative -mt-14 pt-20 text-center">
        <div className="glow" />
        <div className="gridlines" />
        <p className="badge rise mx-auto">
          <span className="badge-dot">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> Live
          </span>
          Mainnet snapshot · {t.assets} Solana assets · {new Date(snapshot.generatedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })}
        </p>
        <h1 className="display mx-auto mt-8 max-w-5xl text-[clamp(2.8rem,7vw,6.2rem)]">
          <Money usd={t.valueAtRiskUsd} className="rise text-gradient inline-block pb-2 tabular-nums" />{" "}
          <Kinetic parts={[{ text: "of Solana answers to keys with no quantum backup." }]} start={2} />
        </h1>
        <p className="rise mx-auto mt-6 max-w-2xl text-lg text-muted" style={{ animationDelay: "650ms" }}>
          We trace who can mint, freeze or rewrite every major Solana asset, count the keys an attacker needs, and check whether those keys
          have a post-quantum backup.
        </p>
        <div className="rise mt-9 flex flex-wrap justify-center gap-3" style={{ animationDelay: "800ms" }}>
          <a href="#index" className="btn-primary">
            Explore the index <span aria-hidden>↓</span>
          </a>
          <Link href="/wallet" className="btn-ghost">
            Check a wallet
          </Link>
          <Link href="/app" className="btn-ghost">
            Get the Android app
          </Link>
        </div>

        {/* product shot: the live dashboard, unfolding as it scrolls in */}
        <div className="unfold mx-auto mt-16 max-w-[1120px]">
          <div className="ring-glow rounded-[28px] bg-[#0f0c0a] p-2 shadow-[0_60px_120px_-40px_#ff7a2f40]">
            <div className="rounded-[22px] border border-line bg-panel text-left">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3a312a]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#3a312a]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#3a312a]" />
                <span className="ml-3 rounded-full bg-panel2 px-3 py-1 font-mono text-[11px] text-faint">q-grade / exposure</span>
                <span className="ml-auto text-xs text-faint">drag the sphere · click a point</span>
              </div>
              <div className="grid gap-0 lg:grid-cols-[1.25fr_1fr]">
                <div className="relative border-b border-line p-3 lg:border-b-0 lg:border-r">
                  <ExposureSphere points={sphere} className="h-[clamp(360px,40vw,500px)]" />
                  <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1 text-[11px] text-muted">
                    {(["good", "watch", "bad", "nr"] as Band[]).map((b) => (
                      <span key={b} className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: BAND_COLOR[b] }} />
                        {BAND_LABEL[b]}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-baseline justify-between">
                    <p className="text-sm font-medium">Largest values at risk</p>
                    <p className="text-xs text-faint">sorted by value at risk</p>
                  </div>
                  <ul className="mt-4 space-y-1">
                    {ranked.slice(0, 7).map((a) => (
                      <li key={a.asset}>
                        <Link href={`/asset/${a.asset}`} className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.03]">
                          <TokenLogo src={a.cg?.imageUrl} symbol={a.symbol} size={30} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold group-hover:text-accent">{a.symbol}</span>
                            <span className="block truncate text-xs text-muted">{a.name}</span>
                          </span>
                          <GradeBadge grade={a.grade} size="sm" />
                          <Money usd={a.valueAtRiskUsd} className="w-20 text-right font-mono text-sm tabular-nums" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 rounded-2xl bg-panel2 p-4">
                    <div className="flex items-baseline justify-between text-xs text-muted">
                      <span>Share of exposed value at risk</span>
                      <span className="font-mono text-fg">{share === null ? "NR" : `${share.toFixed(1)}%`}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#2b241e]">
                      <div className="grow h-full rounded-full bg-gradient-to-r from-amber to-accent" style={{ width: `${share ?? 0}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── logo strip ───────────────────────────────────── */}
      <section className="-mt-12 text-center">
        <p className="text-sm text-muted">Rated this week: stablecoins, liquid staking, tokenized stocks and the long tail</p>
        <div className="marquee mt-6 overflow-hidden">
          <div className="marquee-track flex w-max items-center gap-10">
            {[...logos, ...logos].map((a, i) => (
              <Link key={`${a.asset}-${i}`} href={`/asset/${a.asset}`} tabIndex={i >= logos.length ? -1 : 0} className="flex items-center gap-2.5 opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0">
                <TokenLogo src={a.cg?.imageUrl} symbol={a.symbol} size={28} />
                <span className="display text-xl tracking-[-0.03em]">{a.symbol}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── headline: single, non-rotatable keys ─────────── */}
      <section className="reveal relative overflow-hidden rounded-[32px] border border-bad/25 bg-gradient-to-br from-[#2a0f14] via-[#170d0c] to-[#0f0c0a] p-8 sm:p-12">
        <div className="grid items-end gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="eyebrow !text-bad">One key, no rotation</p>
            <p className="display mt-4 text-[clamp(2.2rem,5vw,4.4rem)] leading-[0.95]">
              <Money usd={singleKeyValue} className="tabular-nums text-bad" /> of Solana token value is controlled by single, non-rotatable keys.
            </p>
            <p className="mt-5 max-w-2xl text-muted">
              {singleKey.length} of {tokens.length} rated tokens have a mint, freeze, upgrade or permanent-delegate power held by one plain
              keypair. On Solana an address is its public key, so these keys are visible today. A smart account or multisig can swap its
              keys later; a bare keypair cannot.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <Link href="/report" className="btn-primary">This week&apos;s readiness report →</Link>
            <Link href="/launches" className="btn-ghost">New launches, graded live</Link>
          </div>
        </div>
      </section>

      {/* ── stats row ────────────────────────────────────── */}
      <section className="grid divide-line overflow-hidden rounded-[28px] border border-line sm:grid-cols-2 sm:divide-x lg:grid-cols-4">
        {[
          ["Exposed value", <Money key="e" usd={t.exposedValueUsd} />, "market value behind the keys we traced"],
          ["Quantum-adjusted (QAMC)", <Money key="q" usd={qamcTotal} />, "stress test, not a price"],
          ["Assets rated", `${t.rated}/${t.assets}`, `${t.assets - t.rated} NR, never guessed`],
          ["Protection target", <Countdown key="c" deadline={snapshot.deadline} />, "31 March 2027"],
        ].map(([k, v, note], i) => (
          <div key={String(k)} className={`reveal bg-panel/60 p-7 ${i > 1 ? "border-t border-line lg:border-t-0" : ""}`}>
            <p className="eyebrow">{k}</p>
            <p className={`display mt-4 tabular-nums ${i === 3 ? "text-2xl tracking-[-0.02em] text-amber" : "text-5xl"}`}>{v}</p>
            <p className="mt-3 text-xs text-faint">{note}</p>
          </div>
        ))}
      </section>

      {/* ── bento: how a grade is built ──────────────────── */}
      <section>
        <div className="mx-auto max-w-3xl text-center">
          <p className="badge mx-auto">
            <span className="badge-dot">Method</span> worst power wins
          </p>
          <h2 className="display mt-6 text-[clamp(2.4rem,5vw,4.4rem)]">
            One grade. <span className="text-gradient">Every key behind it.</span>
          </h2>
          <p className="mt-5 text-lg text-muted">Each rating follows the chain of control onchain, from the token to the last signer.</p>
        </div>

        <div className="mt-14 grid gap-4 lg:grid-cols-6">
          {/* keys to compromise */}
          <Tilt className="reveal rounded-[28px] lg:col-span-3">
            <div className="panel h-full rounded-[28px] p-7">
              <p className="eyebrow">Keys to compromise</p>
              <h3 className="display mt-3 text-3xl">How many keys would an attacker need?</h3>
              {multisigAsset && ms ? (
                <div className="mt-8">
                  <div className="flex items-center gap-3">
                    <TokenLogo src={multisigAsset.cg?.imageUrl} symbol={multisigAsset.symbol} size={36} />
                    <div>
                      <p className="font-semibold">{multisigAsset.symbol}</p>
                      <p className="text-xs text-muted">
                        Squads {ms.threshold}-of-{ms.members?.length} {ms.timeLockSeconds ? `· ${ms.timeLockSeconds}s time lock` : "· no time lock"}
                      </p>
                    </div>
                    <GradeBadge grade={multisigAsset.grade} />
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2" role="img" aria-label={`${ms.threshold} of ${ms.members?.length} keys must sign`}>
                    {(ms.members ?? []).map((m, i) => (
                      <span
                        key={`${m.address}-${i}`}
                        className={`grid h-11 w-11 place-items-center rounded-xl border font-mono text-[10px] ${i < (ms.threshold ?? 0) ? "border-accent/60 bg-accent/15 text-[#ffb27a]" : "border-line bg-panel2 text-faint"}`}
                        title={m.address ?? undefined}
                      >
                        {(m.address ?? "").slice(0, 3)}
                      </span>
                    ))}
                  </div>
                  <p className="mt-4 text-sm text-muted">
                    Highlighted: the {ms.threshold} signatures needed. That makes its keys-to-compromise <span className="font-mono text-fg">{multisigAsset.ktc}</span>.
                  </p>
                </div>
              ) : (
                <p className="mt-6 text-sm text-muted">No multisig-held asset in this snapshot.</p>
              )}
            </div>
          </Tilt>

          {/* ladder */}
          <div className="panel reveal rounded-[28px] p-7 lg:col-span-3">
            <p className="eyebrow">The ladder</p>
            <h3 className="display mt-3 text-3xl">Nine grades, AAA to D</h3>
            <div className="mt-6 flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={totalByBand.map(([b, n]) => `${BAND_LABEL[b]} ${n}`).join(", ")}>
              {totalByBand.map(([b, n]) => (
                <div key={b} className="grow h-full" style={{ flexGrow: n, background: BAND_COLOR[b] }} />
              ))}
            </div>
            <div className="mt-6 grid grid-cols-3 gap-x-4 gap-y-3 text-sm">
              {GRADES.map((g) => (
                <div key={g} className="flex items-center justify-between rounded-xl bg-panel2 px-3 py-2">
                  <span className="font-mono font-semibold" style={{ color: BAND_COLOR[band(g)] }}>
                    {g}
                  </span>
                  <span className="font-mono tabular-nums text-muted">{t.byGrade[g]}</span>
                </div>
              ))}
            </div>
            <Link href="/method" className="mt-6 inline-block text-sm text-accent hover:underline">
              Read the method →
            </Link>
          </div>

          {/* QAMC */}
          <div className="panel reveal rounded-[28px] p-7 lg:col-span-2">
            <p className="eyebrow">QAMC</p>
            <h3 className="display mt-3 text-2xl">Quantum-adjusted market cap</h3>
            <div className="mt-6 space-y-3 text-sm">
              {[
                ["Exposed", t.exposedValueUsd, "#d9cbb8"],
                ["QAMC", qamcTotal, "#ffb547"],
              ].map(([k, v, c]) => (
                <div key={String(k)}>
                  <div className="flex justify-between text-xs text-muted">
                    <span>{k}</span>
                    <Money usd={v as number} className="font-mono text-fg" />
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-panel2">
                    <div className="grow h-full rounded-full" style={{ width: `${((v as number) / (t.exposedValueUsd || 1)) * 100}%`, background: c as string }} />
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-faint">A stress test, not a price: value left if every key without a backup were broken.</p>
          </div>

          {/* tokenized stocks */}
          <div className="panel reveal rounded-[28px] p-7 lg:col-span-2">
            <p className="eyebrow">Tokenized stocks</p>
            <h3 className="display mt-3 text-2xl">{xstocks.length} xStocks tracked</h3>
            <div className="mt-6 flex -space-x-2">
              {xstocks
                .filter((a) => a.cg?.imageUrl)
                .slice(0, 9)
                .map((a) => (
                  <TokenLogo key={a.asset} src={a.cg?.imageUrl} symbol={a.symbol} size={38} className="ring-2 ring-panel" />
                ))}
            </div>
            <p className="mt-5 text-sm text-muted">
              {xsGrades.map(([g, n]) => `${n} graded ${g}`).join(", ")}.{" "}
              {xsSingleMint > 0 && (
                <>
                  For {xsSingleMint === xstocks.length ? "all of them" : `${xsSingleMint} of them`}, the mint authority is{" "}
                  <span className="text-bad">a single key</span>.
                </>
              )}
            </p>
          </div>

          {/* PQ backup */}
          <Link href="/register" className="group reveal relative overflow-hidden rounded-[28px] border border-accent/30 bg-gradient-to-br from-[#2a1609] via-[#1a110b] to-[#120d0a] p-7 lg:col-span-2">
            <p className="eyebrow !text-[#ffb27a]">Devnet prototype</p>
            <h3 className="display mt-3 text-2xl">Register a post-quantum backup key</h3>
            <div className="mt-6 flex flex-wrap gap-2">
              {["ML-DSA-44", "Falcon-512", "SLH-DSA-128s"].map((s) => (
                <span key={s} className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-mono text-[11px] text-[#ffb27a]">
                  {s}
                </span>
              ))}
            </div>
            <p className="mt-5 text-sm text-muted">Keys are generated in your browser. Only a 32-byte commitment goes onchain.</p>
            <span className="mt-5 inline-block text-sm text-fg transition-transform group-hover:translate-x-1">Open →</span>
          </Link>
        </div>
      </section>

      {/* ── full index ───────────────────────────────────── */}
      <section id="index" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="badge">
              <span className="badge-dot">Index</span> {t.assets} assets
            </p>
            <h2 className="display mt-5 text-[clamp(2.2rem,4.5vw,4rem)]">Every asset, every key.</h2>
          </div>
          <p className="max-w-sm text-sm text-muted">Prices and 7-day sparklines from CoinGecko. Grades from Solana RPC. Click any row for its chain of control.</p>
        </div>
        <div className="mt-8">
          <Suspense fallback={<IndexTable rows={snapshot.assets.map(toRow)} />}>
            <IndexWithMarkets assets={snapshot.assets} />
          </Suspense>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-[36px] border border-line px-8 py-20 text-center">
        <div className="glow !top-0 !h-full" />
        <h2 className="display mx-auto max-w-3xl text-[clamp(2.4rem,5vw,4.6rem)]">
          Is your wallet <span className="text-gradient">quantum-ready?</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted">Paste any Solana address. We rate every token it holds and show how much depends on keys with no backup.</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link href="/wallet" className="btn-primary">
            Check a wallet →
          </Link>
          <Link href="/register" className="btn-ghost">
            Add a PQ backup
          </Link>
          <Link href="/app" className="btn-ghost">
            Q-Shield for Android
          </Link>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-6 text-xs text-faint">
        <span>
          Snapshot {new Date(snapshot.generatedAt).toUTCString()} · registry {snapshot.registry}
        </span>
        <Attribution />
      </section>
    </div>
  );
}
