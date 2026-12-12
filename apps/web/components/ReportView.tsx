import type { ExposureReport, Level } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { Addr, Card, Ev } from "@/components/ui";
import { BAND_COLOR } from "@/lib/format";

const LEVEL_TEXT: Record<Level, string> = { good: "Low exposure", watch: "Watch", bad: "High exposure", nr: "Context / not rated" };
const KEY_COLOR = { keypair: "#e85a71", program: "#3cae9a", unknown: "#8c8475" } as const;

function FactorValue({ f }: { f: ExposureReport["factors"][number] }) {
  if (f.value === null) return <span className="text-nr">NR</span>;
  if (f.unit === "usd" && typeof f.value === "number") return <Money usd={f.value} />;
  if (f.unit === "percent" && typeof f.value === "number") return <>{f.value.toFixed(1)}%</>;
  if (f.unit === "keys") return <>{f.value} {f.value === 1 ? "key" : "keys"}</>;
  return <>{String(f.value)}</>;
}

export function ReportView({ r }: { r: ExposureReport }) {
  const held = r.holders.top;
  const kp = r.holders.keypairPercent ?? 0;
  const pr = r.holders.programPercent ?? 0;
  const rest = Math.max(0, 100 - kp - pr);
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Quantum Exposure Report</p>
            <h2 className="display mt-2 text-4xl">Factor by factor</h2>
          </div>
          <a href={`/api/v1/report/${r.asset}`} className="btn-ghost !py-1.5 !text-xs" target="_blank" rel="noreferrer">
            JSON ↗
          </a>
        </div>
        <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-fg/90">{r.summary}</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {r.factors.map((f) => (
            <div key={f.id} className="rounded-2xl border border-line bg-panel2/60 p-4" style={{ boxShadow: `inset 3px 0 0 ${BAND_COLOR[f.level]}` }}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted">{f.label}</p>
                <span className="rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ color: BAND_COLOR[f.level], background: `${BAND_COLOR[f.level]}1f` }}>
                  {LEVEL_TEXT[f.level]}
                </span>
              </div>
              <p className="display mt-2 text-3xl tabular-nums">
                <FactorValue f={f} />
                {f.evidence[0] && <Ev id={f.evidence[0]} />}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-muted">{f.explanation}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px] text-faint">{r.disclaimer}</p>
      </Card>

      {r.assetType === "token" && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <Card>
            <p className="eyebrow">Top holders · CoinGecko</p>
            <h3 className="display mt-2 text-3xl">Whose key guards the supply?</h3>
            {held.length ? (
              <>
                <p className="mt-2 text-sm text-muted">
                  A Solana address is its public key. Holders at plain keypair addresses rely on one Ed25519 key each; program-owned accounts
                  (pools, vaults, multisigs) have no private key at all.
                </p>
                <div className="mt-5 flex h-4 overflow-hidden rounded-full" role="img" aria-label={`keypair ${kp.toFixed(1)}%, program ${pr.toFixed(1)}%, other holders ${rest.toFixed(1)}%`}>
                  <div className="grow" style={{ flexGrow: kp, background: KEY_COLOR.keypair }} />
                  <div className="grow" style={{ flexGrow: pr, background: KEY_COLOR.program }} />
                  <div className="grow" style={{ flexGrow: rest, background: "#2b241e" }} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                  <span><b style={{ color: KEY_COLOR.keypair }}>■</b> keypair {kp.toFixed(1)}%</span>
                  <span><b style={{ color: KEY_COLOR.program }}>■</b> program-owned {pr.toFixed(1)}%</span>
                  <span><b className="text-line">■</b> rest of supply {rest.toFixed(1)}%</span>
                </div>
                <ol className="mt-5 max-h-[22rem] space-y-1 overflow-y-auto pr-2 text-sm">
                  {held.slice(0, 20).map((h) => (
                    <li key={h.rank} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                      <span className="w-6 text-right font-mono text-xs text-faint">{h.rank}</span>
                      <Addr a={h.address} />
                      {h.label && <span className="truncate text-xs text-muted">{h.label}</span>}
                      <span className="ml-auto rounded-full px-2 py-0.5 text-[10px]" style={{ color: KEY_COLOR[h.keyType], background: `${KEY_COLOR[h.keyType]}1f` }}>
                        {h.keyType === "keypair" ? "1 key" : h.keyType === "program" ? "no key" : "?"}
                      </span>
                      <span className="w-14 text-right font-mono text-xs tabular-nums">{h.percentage?.toFixed(2)}%</span>
                      <Money usd={h.valueUsd} className="w-20 text-right font-mono text-xs tabular-nums text-muted" />
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="mt-4 text-sm text-muted">CoinGecko has no top-holder list for this token yet (NR).</p>
            )}
          </Card>

          <div className="space-y-6">
            <Card>
              <p className="eyebrow">Token security · CoinGecko</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {[
                  ["Mint authority (CG flag)", r.security.cgMintAuthority ?? "NR"],
                  ["Freeze authority (CG flag)", r.security.cgFreezeAuthority ?? "NR"],
                  ["GeckoTerminal score", r.security.gtScore === null ? "NR" : r.security.gtScore.toFixed(0)],
                  ["Holders", r.security.holderCount?.toLocaleString("en-US") ?? "NR"],
                  ["Top 10 own", r.security.top10Percent === null ? "NR" : `${r.security.top10Percent.toFixed(1)}%`],
                  ["Honeypot check", r.security.honeypot ?? "NR"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="font-mono">{v}</dd>
                  </div>
                ))}
              </dl>
              {r.security.categories.length > 0 && <p className="mt-3 text-xs text-muted">Categories: {r.security.categories.join(", ")}</p>}
              {r.security.crossCheck.map((c) => (
                <p key={c} className="mt-3 rounded-lg border border-watch/40 bg-watch/10 px-3 py-2 text-xs">
                  {c}
                </p>
              ))}
            </Card>
            <Card>
              <p className="eyebrow">Liquidity · CoinGecko onchain pools</p>
              {r.pools.length ? (
                <table className="mt-3 w-full text-sm">
                  <thead className="text-left text-[11px] text-faint">
                    <tr>
                      <th className="pb-1 font-normal">Pool</th>
                      <th className="pb-1 text-right font-normal">Reserve</th>
                      <th className="pb-1 text-right font-normal">24h vol</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.pools.slice(0, 6).map((p) => (
                      <tr key={p.address} className="border-t border-line">
                        <td className="py-1.5">
                          <span className="block truncate">{p.name}</span>
                          <span className="text-[11px] text-faint">{p.dex ?? "dex ?"}{p.createdAt ? ` · since ${p.createdAt.slice(0, 10)}` : ""}</span>
                        </td>
                        <td className="text-right font-mono text-xs tabular-nums"><Money usd={p.reserveUsd} /></td>
                        <td className="text-right font-mono text-xs tabular-nums text-muted"><Money usd={p.volume24hUsd} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-3 text-sm text-muted">No pools returned (NR).</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
