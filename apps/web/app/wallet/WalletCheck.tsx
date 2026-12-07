"use client";
import Link from "next/link";
import { useState } from "react";
import type { WalletReport } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { GradeBadge } from "@/components/ui";
import { short } from "@/lib/format";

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

  const r = state.report;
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
      </form>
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
              <p className="text-xs text-muted">Depends on unprotected keys</p>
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
                    <Link href={`/asset/${h.mint}`} className="hover:underline">
                      {h.symbol ?? <span className="font-mono">{short(h.mint)}</span>}
                    </Link>
                    <span className="ml-2 text-xs text-muted">{h.ratedFrom === "unrated" ? "not in snapshot" : h.ratedFrom}</span>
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
          {r.droppedDust > 0 && <p className="mt-2 text-xs text-muted">{r.droppedDust} holdings under $1 or without a price were left out.</p>}
        </div>
      )}
    </div>
  );
}
