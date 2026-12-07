// CoinGecko market data for charts. Every series keeps the evidence id of the response it came from.
import { cacheLife } from "next/cache";
import { cg } from "@q-grade/core";
import { clients } from "./clients";

export type MarketRow = {
  id: string;
  /** 7-day hourly prices, downsampled for the table */
  spark: number[];
  change24h: number | null;
  change7d: number | null;
  price: number | null;
  evidenceId: string;
};

function downsample(xs: number[], n: number): number[] {
  if (xs.length <= n) return xs;
  const step = (xs.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => xs[Math.round(i * step)]);
}

/** One /coins/markets call per 250 ids (sparkline=true). Missing ids simply have no row. */
export async function marketsFor(ids: string[]): Promise<{ rows: Record<string, MarketRow>; error?: string }> {
  "use cache";
  cacheLife("hours");
  const rows: Record<string, MarketRow> = {};
  try {
    const c = clients();
    const uniq = [...new Set(ids)].sort();
    for (let i = 0; i < uniq.length; i += 250) {
      const r = await cg.coinsMarkets(c.cg, { ids: uniq.slice(i, i + 250), perPage: 250, sparkline: true });
      for (const m of r.data) {
        const prices = (m.sparkline_in_7d?.price ?? []).filter((p): p is number => typeof p === "number");
        rows[m.id] = {
          id: m.id,
          spark: downsample(prices, 42),
          change24h: m.price_change_percentage_24h ?? null,
          change7d: m.price_change_percentage_7d_in_currency ?? null,
          price: m.current_price,
          evidenceId: r.evidenceId,
        };
      }
    }
    return { rows };
  } catch (e) {
    cacheLife("minutes"); // a failed fetch is retried soon instead of cached for hours
    return { rows, error: e instanceof Error ? e.message : String(e) };
  }
}

export type ChartSeries = { t: number[]; price: (number | null)[]; marketCap: (number | null)[]; evidenceId: string };

/** GET /coins/{id}/market_chart?days=N (daily points beyond 90 days, hourly below). */
export async function chartFor(id: string, days = 90): Promise<ChartSeries | { error: string }> {
  "use cache";
  cacheLife("hours");
  try {
    const c = clients();
    const r = await cg.marketChart(c.cg, id, days);
    const mc = new Map(r.data.market_caps.map(([t, v]) => [t, v]));
    const pts = r.data.prices;
    // keep at most ~180 points so the SVG stays light
    const step = Math.max(1, Math.floor(pts.length / 180));
    const kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    return {
      t: kept.map(([t]) => t),
      price: kept.map(([, p]) => p),
      marketCap: kept.map(([t]) => mc.get(t) ?? null),
      evidenceId: r.evidenceId,
    };
  } catch (e) {
    cacheLife("minutes");
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
