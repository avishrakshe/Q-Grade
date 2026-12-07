/** 7-day price sparkline (CoinGecko /coins/markets sparkline_in_7d). Neutral ink + accent end dot; no fake data. */
export function Sparkline({ data, width = 96, height = 28 }: { data: number[] | undefined; width?: number; height?: number }) {
  if (!data || data.length < 2) return <span className="text-xs text-faint">—</span>;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (width - 4) + 2, height - 3 - ((v - min) / span) * (height - 6)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const [lx, ly] = pts[pts.length - 1];
  const id = `sg${Math.round(data[0] * 1e6) % 1e6}${data.length}`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ff7a2f" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ff7a2f" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L${width - 2},${height}L2,${height}Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke="#d9cbb8" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="2.5" fill="#ff7a2f" />
    </svg>
  );
}

export function Change({ pct }: { pct: number | null | undefined }) {
  if (pct === null || pct === undefined) return <span className="text-faint">—</span>;
  if (Math.abs(pct) < 0.005) return <span className="tabular-nums text-muted">0.00%</span>;
  const up = pct >= 0;
  return (
    <span className={`tabular-nums ${up ? "text-[#7fd1bf]" : "text-[#f2909f]"}`}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(2)}%
    </span>
  );
}
