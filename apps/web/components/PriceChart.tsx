"use client";

import { useMemo, useState } from "react";
import { compactUsd } from "@/lib/format";

type Props = { t: number[]; price: (number | null)[]; marketCap: (number | null)[]; evidenceHref: string };

const W = 900;
const H = 260;
const PAD = { l: 8, r: 64, t: 16, b: 28 };

/** Area chart over CoinGecko /coins/{id}/market_chart with a crosshair + tooltip. One axis only. */
export function PriceChart({ t, price, marketCap, evidenceHref }: Props) {
  const [mode, setMode] = useState<"marketCap" | "price">(marketCap.some((v) => v) ? "marketCap" : "price");
  const [hover, setHover] = useState<number | null>(null);
  const series = mode === "price" ? price : marketCap;

  const g = useMemo(() => {
    const idx = series.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    if (idx.length < 2) return null;
    const vals = idx.map((i) => series[i] as number);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || max || 1;
    const lo = min - span * 0.08;
    const hi = max + span * 0.08;
    const t0 = t[idx[0]];
    const t1 = t[idx[idx.length - 1]];
    const x = (ts: number) => PAD.l + ((ts - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const line = idx.map((i, k) => `${k ? "L" : "M"}${x(t[i]).toFixed(1)},${y(series[i] as number).toFixed(1)}`).join("");
    const area = `${line}L${x(t1).toFixed(1)},${H - PAD.b}L${x(t0).toFixed(1)},${H - PAD.b}Z`;
    const ticks = [lo + (hi - lo) * 0.15, lo + (hi - lo) * 0.5, lo + (hi - lo) * 0.85];
    const first = series[idx[0]] as number;
    const last = series[idx[idx.length - 1]] as number;
    return { idx, x, y, line, area, ticks, t0, t1, change: ((last - first) / first) * 100 };
  }, [series, t]);

  if (!g) return <p className="text-sm text-muted">CoinGecko returned no history for this asset (NR).</p>;
  const fmt = (v: number) => (mode === "price" ? (v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${v.toPrecision(3)}`) : compactUsd(v));
  const hi = hover !== null ? g.idx[hover] : null;
  const date = (ts: number) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-line bg-panel p-1 text-xs" role="group" aria-label="Series">
          {(["marketCap", "price"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-full px-3 py-1.5 transition-colors ${mode === m ? "bg-fg text-[#140d08]" : "text-muted hover:text-fg"}`}
            >
              {m === "marketCap" ? "Market cap" : "Price"}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted">
          90 days ·{" "}
          <span className={g.change >= 0 ? "text-[#7fd1bf]" : "text-[#f2909f]"}>
            {g.change >= 0 ? "+" : ""}
            {g.change.toFixed(2)}%
          </span>{" "}
          ·{" "}
          <a href={evidenceHref} className="underline decoration-dotted hover:text-accent">
            CoinGecko source
          </a>
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-4 h-auto w-full touch-none select-none"
        role="img"
        aria-label={`${mode === "price" ? "Price" : "Market cap"} over 90 days`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          let bd = Infinity;
          g.idx.forEach((i, k) => {
            const d = Math.abs(g.x(t[i]) - px);
            if (d < bd) {
              bd = d;
              best = k;
            }
          });
          setHover(best);
        }}
      >
        <defs>
          <linearGradient id="pc-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#ff7a2f" stopOpacity="0.35" />
            <stop offset="1" stopColor="#ff7a2f" stopOpacity="0" />
          </linearGradient>
        </defs>
        {g.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={g.y(v)} y2={g.y(v)} stroke="#2b241e" strokeDasharray="2 4" />
            <text x={W - PAD.r + 8} y={g.y(v) + 4} fill="#6e655a" fontSize="11" fontFamily="var(--font-geist-mono)">
              {fmt(v)}
            </text>
          </g>
        ))}
        <path d={g.area} fill="url(#pc-fill)" />
        <path d={g.line} fill="none" stroke="#ffb547" strokeWidth="2" strokeLinejoin="round" />
        <text x={PAD.l} y={H - 8} fill="#6e655a" fontSize="11" fontFamily="var(--font-geist-mono)">
          {date(g.t0)}
        </text>
        <text x={W - PAD.r} y={H - 8} fill="#6e655a" fontSize="11" textAnchor="end" fontFamily="var(--font-geist-mono)">
          {date(g.t1)}
        </text>
        {hi !== null && (
          <g>
            <line x1={g.x(t[hi])} x2={g.x(t[hi])} y1={PAD.t} y2={H - PAD.b} stroke="#a69c8f" strokeOpacity="0.5" />
            <circle cx={g.x(t[hi])} cy={g.y(series[hi] as number)} r="5" fill="#ff7a2f" stroke="#0b0907" strokeWidth="2" />
            <g transform={`translate(${Math.min(g.x(t[hi]) + 10, W - PAD.r - 150)},${PAD.t + 4})`}>
              <rect width="140" height="44" rx="10" fill="#1e1915" stroke="#2b241e" />
              <text x="12" y="18" fill="#a69c8f" fontSize="11">
                {new Date(t[hi]).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              </text>
              <text x="12" y="35" fill="#f6f0e8" fontSize="13" fontWeight="600">
                {fmt(series[hi] as number)}
              </text>
            </g>
          </g>
        )}
      </svg>
    </div>
  );
}
