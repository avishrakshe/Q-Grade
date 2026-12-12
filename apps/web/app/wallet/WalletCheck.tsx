"use client";
import Link from "next/link";
import { useState } from "react";
import type { WalletReport } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { TokenLogo } from "@/components/TokenLogo";
import { GradeBadge } from "@/components/ui";
import { short } from "@/lib/format";

type Injected = { connect(): Promise<{ publicKey: { toBase58(): string } }> };
function injectedWallet(): Injected | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { phantom?: { solana?: Injected }; solflare?: Injected; backpack?: Injected; solana?: Injected };
  return w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana ?? null;
}

export function WalletCheck({ initial }: { initial?: string }) {
  const [addr, setAddr] = useState(initial ?? "");
  const [state, setState] = useState<{ loading: boolean; report?: WalletReport; error?: string }>({ loading: false });

  async function run(a: string) {
    setState({ loading: true });
    try {
      const res = await fetch(`/api/wallet/${a.trim()}`);
      const body = await res.json();
      if (!res.ok) setState({ loading: false, error: body.error ?? `HTTP ${res.status}` });
      else setState({ loading: false, report: body });
    } catch (e) {
      setState({ loading: false, error: String(e) });
    }
  }

  async function connect() {
    const w = injectedWallet();
    if (!w) {
      setState({ loading: false, error: "No Solana wallet extension found (Phantom, Solflare or Backpack). Paste an address instead." });
      return;
    }
    try {
      // read-only: we only ask for the public address, never a signature
      const { publicKey } = await w.connect();
      const a = publicKey.toBase58();
      setAddr(a);
      await run(a);
    } catch (e) {
      setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  const r = state.report;
  const atRiskPct = r && r.totalValueUsd > 0 ? (r.valueAtRiskUsd / r.totalValueUsd) * 100 : null;
  return (
    <div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (addr.trim()) run(addr);
        }}
      >
        <input
          value={addr}
          onChange={(e) => setAddr(e.target.value)}
          placeholder="Solana wallet address"
          aria-label="Solana wallet address"
          className="min-w-0 flex-1 rounded-full border border-line bg-panel px-4 py-2.5 font-mono text-sm outline-none focus:border-accent"
        />
        <button disabled={state.loading} className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-cream shadow-[0_10px_24px_-12px_#c8551f] transition-transform hover:-translate-y-0.5 disabled:opacity-50">
          {state.loading ? "Checking…" : "Check"}
        </button>
        <button type="button" onClick={connect} disabled={state.loading} className="btn-ghost !py-2.5 !text-sm disabled:opacity-50">
          Connect wallet
        </button>
      </form>
      <p className="mt-2 text-xs text-faint">Connecting only reads your public address. Nothing is signed.</p>
      {state.loading && <p className="mt-4 text-sm text-muted">Reading token accounts from Solana RPC and prices from CoinGecko, then grading what we haven&apos;t rated yet…</p>}
      {state.error && <p className="mt-3 text-sm text-bad">{state.error}</p>}
      {r && (
        <div className="mt-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted">Wallet value (priced, ≥ $1)</p>
              <p className="text-2xl font-semibold tabular-nums">
                <Money usd={r.totalValueUsd} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Depends on keys with no PQ backup{atRiskPct !== null && ` (${atRiskPct.toFixed(0)}%)`}</p>
              <p className="text-2xl font-semibold tabular-nums text-bad">
                <Money usd={r.valueAtRiskUsd} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Not rated (NR)</p>
              <p className="text-2xl font-semibold tabular-nums">
                <Money usd={r.unratedValueUsd} />
              </p>
            </div>
          </div>
          <table className="mt-6 w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-2">Holding</th>
                <th>Grade</th>
                <th className="text-right">Value</th>
                <th className="text-right">At risk</th>
              </tr>
            </thead>
            <tbody>
              {r.holdings.map((h) => (
                <tr key={h.mint} className="border-t border-line">
                  <td className="py-2">
                    <Link href={`/asset/${h.mint}`} className="flex items-center gap-2.5 hover:underline">
                      <TokenLogo src={h.imageUrl} symbol={h.symbol} size={24} />
                      <span>{h.symbol ?? <span className="font-mono">{short(h.mint)}</span>}</span>
                      <span className="text-xs text-muted">{h.ratedFrom === "unrated" ? "not rated" : h.ratedFrom === "live" ? "graded live" : h.ratedFrom}</span>
                    </Link>
                  </td>
                  <td>
                    <GradeBadge grade={h.grade} size="sm" />
                  </td>
                  <td className="text-right tabular-nums">
                    <Money usd={h.valueUsd} />
                  </td>
                  <td className="text-right tabular-nums">
                    <Money usd={h.valueAtRiskUsd} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.droppedDust > 0 && <p className="mt-2 text-xs text-muted">{r.droppedDust} holdings under $1 or without a CoinGecko price were left out.</p>}
          {r.skippedMints > 0 && <p className="mt-1 text-xs text-muted">This address holds more mints than we price at once; {r.skippedMints} were not checked.</p>}
          <p className="mt-4 text-xs text-faint">
            Prices: CoinGecko onchain token prices. Grades: Q-Grade snapshot, or live from Solana RPC for the most valuable unrated holdings.{" "}
            <a href={`/api/v1/wallet/${r.address}`} className="underline decoration-dotted" target="_blank" rel="noreferrer">JSON</a>
          </p>
        </div>
      )}
    </div>
  );
}
