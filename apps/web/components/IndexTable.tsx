"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Grade } from "@q-grade/core";
import { Money } from "./Currency";
import { Change, Sparkline } from "./Sparkline";
import { TokenLogo } from "./TokenLogo";
import { GradeBadge } from "./ui";
import { POWER_LABEL, ktcLabel } from "@/lib/format";

export type IndexRow = {
  asset: string;
  symbol: string | null;
  name: string | null;
  logo: string | null;
  grade: Grade;
  ktc: number | null;
  worstPower: string | null;
  exposed: number | null;
  basis: string | null;
  atRisk: number | null;
  sectors: string[];
  spark?: number[];
  change7d?: number | null;
};

const TABS = [
  ["all", "All assets"],
  ["stablecoin", "Stablecoins"],
  ["xstock", "Tokenized stocks"],
  ["long-tail", "Long tail"],
  ["program", "Programs"],
] as const;
const SORTS = [
  ["atRisk", "At risk"],
  ["exposed", "Exposed"],
  ["ktc", "Keys"],
] as const;
const BASIS: Record<string, string> = { market_cap: "mcap", fdv: "FDV", solana_supply: "SOL supply" };

export function IndexTable({ rows }: { rows: IndexRow[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("atRisk");
  const [limit, setLimit] = useState(25);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const filtered = rows.filter(
      (r) =>
        (tab === "all" || r.sectors.includes(tab)) &&
        (!needle || r.symbol?.toLowerCase().includes(needle) || r.name?.toLowerCase().includes(needle) || r.asset.toLowerCase().startsWith(needle)),
    );
    const key = (r: IndexRow) => (sort === "ktc" ? -(r.ktc === Infinity ? 1e9 : (r.ktc ?? -1)) : (r[sort] ?? -1));
    return filtered.sort((a, b) => key(b) - key(a) || (b.exposed ?? -1) - (a.exposed ?? -1));
  }, [rows, tab, q, sort]);
  const counts = useMemo(() => Object.fromEntries(TABS.map(([k]) => [k, k === "all" ? rows.length : rows.filter((r) => r.sectors.includes(k)).length])), [rows]);

  return (
    <div className="panel overflow-hidden rounded-[28px]">
      <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Sector">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => {
                setTab(k);
                setLimit(25);
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm transition-colors ${tab === k ? "bg-fg text-[#140d08]" : "text-muted hover:bg-panel2 hover:text-fg"}`}
            >
              {label} <span className={tab === k ? "text-[#140d08]/60" : "text-faint"}>{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <label className="sr-only" htmlFor="idx-search">
            Search assets
          </label>
          <input
            id="idx-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search symbol, name or mint"
            className="w-56 rounded-full border border-line bg-panel2 px-4 py-2 text-sm outline-none placeholder:text-faint focus:border-accent"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            aria-label="Sort by"
            className="rounded-full border border-line bg-panel2 px-3 py-2 text-sm outline-none focus:border-accent"
          >
            {SORTS.map(([k, l]) => (
              <option key={k} value={k}>
                Sort: {l}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-faint">
            <tr>
              <th className="py-3 pl-5 font-medium">Asset</th>
              <th className="font-medium">Grade</th>
              <th className="font-medium">Keys</th>
              <th className="font-medium">Worst power</th>
              <th className="text-right font-medium">Exposed</th>
              <th className="text-right font-medium">At risk</th>
              <th className="hidden pr-5 text-right font-medium md:table-cell">7d price · CoinGecko</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((r) => (
              <tr key={r.asset} className="group border-t border-line/70 transition-colors hover:bg-white/[0.025]">
                <td className="py-3 pl-5">
                  <Link href={`/asset/${r.asset}`} className="flex items-center gap-3">
                    <TokenLogo src={r.logo} symbol={r.symbol} size={32} />
                    <span className="min-w-0">
                      <span className="block font-semibold transition-colors group-hover:text-accent">{r.symbol ?? r.asset.slice(0, 6)}</span>
                      <span className="block max-w-[14rem] truncate text-xs text-muted">{r.name ?? "—"}</span>
                    </span>
                  </Link>
                </td>
                <td>
                  <GradeBadge grade={r.grade} size="sm" />
                </td>
                <td className="font-mono tabular-nums">{ktcLabel(r.ktc)}</td>
                <td className="text-xs text-muted">{r.worstPower ? POWER_LABEL[r.worstPower] : "—"}</td>
                <td className="text-right font-mono tabular-nums">
                  <Money usd={r.exposed} />
                  {r.basis && <span className="ml-1 text-[10px] text-faint">{BASIS[r.basis]}</span>}
                </td>
                <td className="text-right font-mono tabular-nums">{r.grade === "NR" ? <span className="text-nr">NR</span> : <Money usd={r.atRisk} />}</td>
                <td className="hidden pr-5 md:table-cell">
                  <div className="flex items-center justify-end gap-3 text-xs">
                    <Change pct={r.change7d} />
                    <Sparkline data={r.spark} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-muted">
        <span>
          Showing {Math.min(limit, list.length)} of {list.length}
        </span>
        {limit < list.length && (
          <button onClick={() => setLimit((l) => l + 50)} className="btn-ghost !px-4 !py-1.5 !text-xs">
            Show more
          </button>
        )}
      </div>
    </div>
  );
}
