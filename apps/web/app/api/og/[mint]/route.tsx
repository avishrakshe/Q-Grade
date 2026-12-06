import { ImageResponse } from "next/og";
import { BAND_COLOR, POWER_LABEL, band, compactUsd, ktcLabel, short } from "@/lib/format";
import { ratingSummary } from "@/lib/rating";

// Share image for an asset: 1200x630 (Open Graph) or ?shape=square (Blink icon).
export async function GET(req: Request, ctx: RouteContext<"/api/og/[mint]">) {
  const { mint } = await ctx.params;
  const square = new URL(req.url).searchParams.get("shape") === "square";
  const r = await ratingSummary(mint);
  const size = square ? { width: 1080, height: 1080 } : { width: 1200, height: 630 };
  if ("error" in r) return new Response(r.error, { status: 400 });
  const c = BAND_COLOR[band(r.grade)];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0d1117",
          color: "#e6edf3",
          padding: 64,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: "#8b96a5" }}>
          <span>Q-Grade · post-quantum readiness</span>
          <span>{r.source === "snapshot" ? "snapshot" : "live"}</span>
        </div>
        <div style={{ display: "flex", flexDirection: square ? "column" : "row", alignItems: square ? "flex-start" : "center", gap: 48 }}>
          <div
            style={{
              display: "flex",
              flexShrink: 0,
              fontSize: r.grade.length >= 3 ? 130 : 170,
              fontWeight: 800,
              color: c,
              border: `6px solid ${c}`,
              borderRadius: 28,
              padding: "8px 40px",
              background: `${c}22`,
            }}
          >
            {r.grade}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, flexShrink: 1, minWidth: 0 }}>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 700 }}>{r.symbol ?? short(r.mint, 6)}</div>
            <div style={{ display: "flex", fontSize: 34, color: "#8b96a5" }}>{r.name ?? r.mint}</div>
            <div style={{ display: "flex", fontSize: 34, marginTop: 12 }}>
              Keys to compromise: {ktcLabel(r.ktc)}
              {r.worstPower ? ` · ${POWER_LABEL[r.worstPower]}` : ""}
            </div>
            {r.valueAtRiskUsd !== null && r.valueAtRiskUsd > 0 && (
              <div style={{ display: "flex", fontSize: 34, color: "#e0457b" }}>
                {compactUsd(r.valueAtRiskUsd)} depends on keys with no PQ backup
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#8b96a5" }}>
          <span>Data provided by CoinGecko · Solana RPC</span>
          <span>QAMC is a stress test, not a price</span>
        </div>
      </div>
    ),
    { ...size, headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } },
  );
}
