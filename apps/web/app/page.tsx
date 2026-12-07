import Link from "next/link";
import { GRADES } from "@q-grade/core";
import { Countdown } from "@/components/Countdown";
import { Money } from "@/components/Currency";
import { ExposureSphere, type SpherePoint } from "@/components/ExposureSphere";
import { Kinetic } from "@/components/Kinetic";
import { Tilt } from "@/components/Tilt";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { BAND_COLOR, BAND_COLOR_DARK, BAND_LABEL, POWER_LABEL, band, ktcLabel, type Band } from "@/lib/format";

const BASIS: Record<string, string> = { market_cap: "market cap", fdv: "FDV", solana_supply: "Solana supply" };

export default function Home() {
  if (!snapshot)
    return (
      <Card>
        <h1 className="display rise text-5xl">No snapshot yet</h1>
        <p className="mt-4 text-muted">
          Run <code className="font-mono">pnpm scan</code> at the repo root to build <code className="font-mono">data/snapshots/latest.json</code>.
        </p>
      </Card>
    );
  const t = snapshot.totals;
  const ranked = snapshot.assets.filter((a) => a.assetType === "token" && (a.valueAtRiskUsd ?? 0) > 0).slice(0, 20);
  const share = t.exposedValueUsd ? (t.valueAtRiskUsd / t.exposedValueUsd) * 100 : null;
  const sphere: SpherePoint[] = snapshot.assets.map((a) => ({
    mint: a.asset,
    label: a.symbol ?? a.name ?? a.asset.slice(0, 6),
    grade: a.grade,
    valueUsd: a.marketCap.usd,
  }));
  const maxCount = Math.max(1, ...GRADES.map((g) => t.byGrade[g]));

  return (
    <div className="space-y-28">
      {/* ── hero ─────────────────────────────────────────── */}
      <section className="grid items-stretch gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col justify-center py-4">
          <div>
            <p className="eyebrow rise">
              <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-accent align-middle" />
              Solana · post-quantum exposure index · {snapshot.generatedAt.slice(0, 10)}
            </p>
            <h1 className="display mt-8">
              <Money usd={t.valueAtRiskUsd} className="rise block text-[clamp(4.5rem,11.5vw,11.5rem)] tabular-nums tracking-[-0.06em]" />
              <span className="mt-2 block text-[clamp(2.4rem,5.4vw,5.2rem)] leading-[0.95]">
                <Kinetic parts={[{ text: "answers to keys with", className: "italic text-muted" }, { text: "no quantum backup.", className: "text-accent" }]} />
              </span>
            </h1>
          </div>
          <p className="rise mt-10 max-w-lg text-lg leading-relaxed text-muted" style={{ animationDelay: "700ms" }}>
            Every Solana asset is controlled by someone&apos;s keys. We trace who, count how many keys it takes, and check whether those keys
            have a post-quantum backup.
          </p>
        </div>

        <div className="espresso relative overflow-hidden rounded-[2rem] p-5 shadow-[0_40px_80px_-40px_#2b1e15]">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-[#b7a895]">
            <span>Exposure sphere · {sphere.length} assets</span>
            <span>drag · hover · click</span>
          </div>
          <ExposureSphere points={sphere} className="h-[clamp(400px,46vw,580px)]" />
          <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-[10px] text-[#b7a895]">
            {(["good", "watch", "bad", "nr"] as Band[]).map((b) => (
              <span key={b} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: BAND_COLOR_DARK[b] }} />
                {BAND_LABEL[b]}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ── bento stats ──────────────────────────────────── */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel reveal rounded-[1.75rem] p-6">
          <p className="eyebrow">Exposed value</p>
          <p className="display mt-6 text-6xl tabular-nums">
            <Money usd={t.exposedValueUsd} />
          </p>
          <p className="mt-3 text-sm text-muted">market value that answers to the keys we traced</p>
        </div>
        <div className="panel reveal rounded-[1.75rem] p-6">
          <p className="eyebrow">Share at risk</p>
          <p className="display mt-6 text-6xl tabular-nums">{share === null ? "NR" : `${share.toFixed(1)}%`}</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-panel2">
            <div className="grow h-full rounded-full bg-bad" style={{ width: `${share ?? 0}%` }} />
          </div>
        </div>
        <div className="panel reveal rounded-[1.75rem] p-6">
          <p className="eyebrow">Assets rated</p>
          <p className="display mt-6 text-6xl tabular-nums">
            {t.rated}
            <span className="text-3xl text-faint"> / {t.assets}</span>
          </p>
          <p className="mt-3 text-sm text-muted">the rest are NR: never guessed</p>
        </div>
        <div className="reveal relative overflow-hidden rounded-[1.75rem] bg-accent p-6 text-cream">
          <p className="font-mono text-[0.7rem] uppercase tracking-[0.2em] text-cream/80">Protection target · 31.03.2027</p>
          <p className="mt-6 font-mono text-[clamp(1.4rem,2.2vw,2rem)] leading-tight tracking-tight">
            <Countdown deadline={snapshot.deadline} />
          </p>
          <p className="mt-3 text-sm text-cream/85">Holders get backup keys. Authority keys are not covered: that gap is this index.</p>
          <span className="display pointer-events-none absolute -bottom-10 -right-2 text-[10rem] italic text-cream/10">Q</span>
        </div>
      </section>

      {/* ── ticker ───────────────────────────────────────── */}
      <section className="marquee -mx-6 overflow-hidden border-y border-line py-6" aria-label="Largest values at quantum risk">
        <div className="marquee-track flex w-max gap-14 whitespace-nowrap">
          {[...ranked, ...ranked].map((a, i) => (
            <Link key={`${a.asset}-${i}`} href={`/asset/${a.asset}`} className="group flex items-baseline gap-3" tabIndex={i >= ranked.length ? -1 : 0}>
              <span className="font-mono text-xs font-bold" style={{ color: BAND_COLOR[band(a.grade)] }}>
                {a.grade}
              </span>
              <span className="display text-5xl transition-colors group-hover:text-accent">{a.symbol}</span>
              <Money usd={a.valueAtRiskUsd} className="font-mono text-sm text-muted" />
              <span className="text-faint">✳</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ── grade ladder ─────────────────────────────────── */}
      <section className="grid gap-12 lg:grid-cols-[1fr_1.5fr]">
        <div className="reveal">
          <p className="eyebrow">The ladder</p>
          <h2 className="display mt-5 text-[clamp(3rem,5.5vw,5.5rem)]">
            Nine grades. <span className="display-soft italic text-accent">The worst power wins.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg text-muted">
            AAA means nobody can change the asset. D means one key, recently moved, can rewrite it. NR means part of the chain could not be
            resolved, and it is never guessed.
          </p>
          <Link href="/method" className="mt-8 inline-flex items-center gap-2 rounded-full bg-espresso px-5 py-2.5 text-sm text-cream transition-transform hover:-translate-y-0.5">
            Read the method <span aria-hidden>→</span>
          </Link>
        </div>
        <div className="panel reveal rounded-[2rem] p-6" role="table" aria-label="Assets and value per grade">
          {GRADES.map((g) => {
            const n = t.byGrade[g];
            const c = BAND_COLOR[band(g)];
            return (
              <div key={g} role="row" className="group grid grid-cols-[5rem_1fr_6.5rem_7rem] items-center gap-4 border-b border-line/70 py-2.5 last:border-0">
                <span role="cell" className="display text-5xl transition-[font-variation-settings] duration-500 group-hover:[font-variation-settings:'SOFT'_100,'WONK'_1,'opsz'_144]" style={{ color: c }}>
                  {g}
                </span>
                <div role="cell" className="h-3 overflow-hidden rounded-full bg-panel2">
                  <div className="grow h-full rounded-full" style={{ width: `${(n / maxCount) * 100}%`, background: c }} />
                </div>
                <span role="cell" className="text-right font-mono text-sm tabular-nums">
                  {n} <span className="text-faint">{n === 1 ? "asset" : "assets"}</span>
                </span>
                <span role="cell" className="text-right font-mono text-sm tabular-nums text-muted">
                  {n === 0 ? "—" : t.valueByGrade[g] > 0 ? <Money usd={t.valueByGrade[g]} /> : <span className="text-faint">unpriced</span>}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── largest exposures ────────────────────────────── */}
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="display text-[clamp(2.6rem,5vw,4.8rem)]">
            Largest values <span className="italic text-muted">at quantum risk</span>
          </h2>
          <p className="eyebrow">tilt the cards ↯</p>
        </div>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {ranked.slice(0, 3).map((a, i) => (
            <Tilt key={a.asset} className="reveal rounded-[2rem]">
              <Link href={`/asset/${a.asset}`} className={`block rounded-[2rem] p-7 ${i === 0 ? "espresso" : "panel"}`}>
                <div className="flex items-start justify-between">
                  <span className={`display text-7xl ${i === 0 ? "text-[#6f5f50]" : "text-faint"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <GradeBadge grade={a.grade} dark={i === 0} />
                </div>
                <p className="display lift mt-10 text-7xl">{a.symbol}</p>
                <p className={`mt-1 truncate text-sm ${i === 0 ? "text-[#b7a895]" : "text-muted"}`}>{a.name}</p>
                <p className="display mt-10 text-5xl tabular-nums" style={{ color: i === 0 ? BAND_COLOR_DARK.bad : BAND_COLOR.bad }}>
                  <Money usd={a.valueAtRiskUsd} />
                </p>
                <p className={`mt-2 font-mono text-xs ${i === 0 ? "text-[#b7a895]" : "text-muted"}`}>
                  of <Money usd={a.marketCap.usd} /> {a.marketCap.basis ? BASIS[a.marketCap.basis] : ""} · KtC {ktcLabel(a.ktc)} ·{" "}
                  {a.worstPower ? POWER_LABEL[a.worstPower] : "—"}
                </p>
              </Link>
            </Tilt>
          ))}
        </div>

        <div className="panel reveal mt-6 overflow-x-auto rounded-[2rem] px-6 py-2">
          <table className="w-full text-sm">
            <thead className="eyebrow text-left">
              <tr>
                <th className="py-4 font-normal">#</th>
                <th className="font-normal">Asset</th>
                <th className="font-normal">Grade</th>
                <th className="font-normal">KtC</th>
                <th className="font-normal">Worst power</th>
                <th className="text-right font-normal">Exposed</th>
                <th className="text-right font-normal">At risk</th>
              </tr>
            </thead>
            <tbody>
              {ranked.slice(3).map((a, i) => (
                <tr key={a.asset} className="group border-t border-line/70 transition-colors hover:bg-panel2/60">
                  <td className="py-3 font-mono text-faint">{String(i + 4).padStart(2, "0")}</td>
                  <td>
                    <Link href={`/asset/${a.asset}`} className="flex items-baseline gap-3">
                      <span className="display text-2xl transition-colors group-hover:text-accent">{a.symbol ?? "—"}</span>
                      <span className="hidden truncate text-xs text-muted sm:inline">{a.name}</span>
                    </Link>
                  </td>
                  <td>
                    <GradeBadge grade={a.grade} size="sm" />
                  </td>
                  <td className="font-mono">{ktcLabel(a.ktc)}</td>
                  <td className="text-xs text-muted">{a.worstPower ? POWER_LABEL[a.worstPower] : "—"}</td>
                  <td className="text-right font-mono tabular-nums">
                    <Money usd={a.marketCap.usd} />
                    <span className="ml-1 text-[10px] text-faint">{a.marketCap.basis ? BASIS[a.marketCap.basis] : ""}</span>
                    <Ev id={a.marketCap.evidenceId} />
                  </td>
                  <td className="text-right font-mono tabular-nums">
                    <Money usd={a.valueAtRiskUsd} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-6 font-mono text-[11px] text-faint">
        <span>
          snapshot {new Date(snapshot.generatedAt).toUTCString()} · {t.assets} assets · registry {snapshot.registry}
        </span>
        <Attribution />
      </section>
    </div>
  );
}
