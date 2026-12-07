import Link from "next/link";
import { GRADES } from "@q-grade/core";
import { Countdown } from "@/components/Countdown";
import { Money } from "@/components/Currency";
import { ExposureSphere, type SpherePoint } from "@/components/ExposureSphere";
import { Tilt } from "@/components/Tilt";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { BAND_COLOR, POWER_LABEL, band, ktcLabel } from "@/lib/format";

const BASIS: Record<string, string> = { market_cap: "market cap", fdv: "FDV", solana_supply: "Solana supply" };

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
    <div className="space-y-24">
      {/* ── hero ─────────────────────────────────────────── */}
      <section className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr]">
        <div className="rise">
          <p className="eyebrow">Solana · post-quantum exposure index · {snapshot.generatedAt.slice(0, 10)}</p>
          <h1 className="display mt-6 text-[clamp(3rem,7.5vw,7.5rem)]">
            <Money usd={t.valueAtRiskUsd} className="block text-[clamp(4.5rem,11vw,11rem)] tabular-nums text-fg" />
            <span className="italic text-muted">answers to keys with</span> <span className="text-accent">no quantum backup.</span>
          </h1>
          <div className="mt-10 grid max-w-2xl grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line font-mono text-xs">
            {[
              ["exposed", <Money key="e" usd={t.exposedValueUsd} />],
              ["share at risk", share === null ? "NR" : `${share.toFixed(1)}%`],
              ["assets rated", `${t.rated} / ${t.assets}`],
            ].map(([k, v]) => (
              <div key={String(k)} className="bg-bg/90 p-4">
                <div className="text-[10px] uppercase tracking-[0.2em] text-faint">{k}</div>
                <div className="mt-1 text-lg text-fg">{v}</div>
              </div>
            ))}
          </div>
        </div>
        <ExposureSphere points={sphere} className="h-[clamp(420px,52vw,640px)]" />
      </section>

      {/* ── deadline ─────────────────────────────────────── */}
      <section className="grid gap-8 border-y border-line py-10 md:grid-cols-[auto_1fr] md:items-end">
        <div>
          <p className="eyebrow">Solana post-quantum asset protection target</p>
          <p className="display mt-3 text-[clamp(3rem,6vw,5.5rem)]">31.03.2027</p>
        </div>
        <div className="md:text-right">
          <p className="font-mono text-[clamp(1.6rem,3.4vw,3rem)] tracking-tight text-accent">
            <Countdown deadline={snapshot.deadline} />
          </p>
          <p className="mt-2 text-sm text-muted md:ml-auto md:max-w-xl">
            Holders get backup keys. The authority keys behind tokens and protocols are not covered — that gap is what this index measures.
          </p>
        </div>
      </section>

      {/* ── ticker ───────────────────────────────────────── */}
      <section className="marquee -mx-6 overflow-hidden" aria-label="Largest values at quantum risk">
        <div className="marquee-track flex w-max gap-12 whitespace-nowrap">
          {[...ranked, ...ranked].map((a, i) => (
            <Link key={`${a.asset}-${i}`} href={`/asset/${a.asset}`} className="flex items-baseline gap-3 hover:text-accent" tabIndex={i >= ranked.length ? -1 : 0}>
              <span className="font-mono text-xs" style={{ color: BAND_COLOR[band(a.grade)] }}>
                {a.grade}
              </span>
              <span className="display text-4xl">{a.symbol}</span>
              <Money usd={a.valueAtRiskUsd} className="font-mono text-sm text-muted" />
            </Link>
          ))}
        </div>
      </section>

      {/* ── grade ladder ─────────────────────────────────── */}
      <section className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <p className="eyebrow">The ladder</p>
          <h2 className="display mt-4 text-6xl">
            Nine grades. <span className="italic text-muted">The worst power wins.</span>
          </h2>
          <p className="mt-6 max-w-md text-muted">
            AAA means nobody can change the asset. D means one key, recently moved, can rewrite it. NR means part of the chain could not be
            resolved — it is never guessed.
          </p>
          <Link href="/method" className="mt-6 inline-block font-mono text-xs uppercase tracking-[0.2em] text-accent hover:underline">
            Read the method →
          </Link>
        </div>
        <div className="space-y-1" role="table" aria-label="Assets and value per grade">
          {GRADES.map((g) => {
            const n = t.byGrade[g];
            const c = BAND_COLOR[band(g)];
            return (
              <div key={g} role="row" className="group grid grid-cols-[5.5rem_1fr_7rem_7rem] items-center gap-4 border-b border-line/60 py-2">
                <span role="cell" className="display text-5xl" style={{ color: c }}>
                  {g}
                </span>
                <div role="cell" className="h-3 overflow-hidden rounded-r-[4px] bg-panel2">
                  <div className="h-full rounded-r-[4px] transition-all duration-700 group-hover:brightness-125" style={{ width: `${(n / maxCount) * 100}%`, background: c }} />
                </div>
                <span role="cell" className="text-right font-mono text-sm tabular-nums">
                  {n} <span className="text-faint">assets</span>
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
        <p className="eyebrow">Largest values at quantum risk</p>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {ranked.slice(0, 3).map((a, i) => (
            <Tilt key={a.asset} className="rounded-2xl">
              <Link href={`/asset/${a.asset}`} className="panel block rounded-2xl p-7">
                <div className="flex items-start justify-between">
                  <span className="display text-7xl text-faint">{String(i + 1).padStart(2, "0")}</span>
                  <GradeBadge grade={a.grade} />
                </div>
                <p className="display lift mt-8 text-6xl">{a.symbol}</p>
                <p className="mt-1 truncate text-sm text-muted">{a.name}</p>
                <p className="mt-8 font-mono text-3xl tabular-nums text-bad">
                  <Money usd={a.valueAtRiskUsd} />
                </p>
                <p className="mt-1 font-mono text-xs text-muted">
                  of <Money usd={a.marketCap.usd} /> {a.marketCap.basis ? BASIS[a.marketCap.basis] : ""} · KtC {ktcLabel(a.ktc)} ·{" "}
                  {a.worstPower ? POWER_LABEL[a.worstPower] : "—"}
                </p>
              </Link>
            </Tilt>
          ))}
        </div>

        <div className="mt-10 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="eyebrow text-left">
              <tr>
                <th className="py-3 font-normal">#</th>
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
                <tr key={a.asset} className="group border-t border-line/60 transition-colors hover:bg-panel">
                  <td className="py-3 font-mono text-faint">{String(i + 4).padStart(2, "0")}</td>
                  <td>
                    <Link href={`/asset/${a.asset}`} className="flex items-baseline gap-3">
                      <span className="display text-2xl group-hover:text-accent">{a.symbol ?? "—"}</span>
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
