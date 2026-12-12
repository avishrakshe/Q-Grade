// Embeddable live card (iframe). Self-contained HTML so it carries none of the site chrome.
import { BAND_COLOR, POWER_LABEL, band, compactUsd, ktcLabel, short } from "@/lib/format";
import { appUrl, ratingSummary } from "@/lib/rating";

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET(req: Request, ctx: RouteContext<"/embed/[mint]">) {
  const { mint } = await ctx.params;
  const r = await ratingSummary(mint);
  const base = appUrl(req);
  if ("error" in r) return new Response(`<p style="font-family:sans-serif">Q-Grade: ${esc(r.error)}</p>`, { status: 400, headers: { "content-type": "text/html" } });
  const c = BAND_COLOR[band(r.grade)];
  const share = r.marketCapUsd && r.valueAtRiskUsd !== null ? Math.round((r.valueAtRiskUsd / r.marketCapUsd) * 100) : null;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Q-Grade ${esc(r.grade)}</title>
<style>
*{box-sizing:border-box;margin:0}body{font-family:Inter,system-ui,sans-serif;background:transparent}
a{color:inherit;text-decoration:none}
.c{display:flex;flex-direction:column;justify-content:space-between;height:200px;max-width:360px;padding:18px 20px;border-radius:16px;background:linear-gradient(160deg,#1a140f,#0f0c0a);border:1px solid #2b241e;color:#f6f0e8}
.t{display:flex;justify-content:space-between;font-size:11px;color:#a69c8f}.m{display:flex;align-items:center;gap:16px}
.g{font-weight:700;font-size:${r.grade.length >= 3 ? 44 : 54}px;letter-spacing:-.04em;color:${c};text-shadow:0 0 30px ${c}55}
.s{font-weight:600;font-size:22px;letter-spacing:-.02em}.n{font-size:12px;color:#a69c8f}.k{font-size:12px;margin-top:4px}
.f{font-size:10px;color:#6e655a}.f b{color:#a69c8f;font-weight:500}
</style></head><body><a class="c" href="${base}/asset/${mint}" target="_blank" rel="noopener">
<div class="t"><span>Q-Grade · post-quantum readiness</span><span>${r.source === "snapshot" ? "snapshot" : "live"}</span></div>
<div class="m"><div class="g">${esc(r.grade)}</div><div><div class="s">${esc(r.symbol ?? short(mint, 5))}</div><div class="n">${esc(r.name ?? "")}</div>
<div class="k">Keys to compromise: <b>${ktcLabel(r.ktc)}</b>${r.worstPower ? ` · ${POWER_LABEL[r.worstPower]}` : ""}</div>
${share !== null && share > 0 ? `<div class="k" style="color:#e85a71">${compactUsd(r.valueAtRiskUsd)} (${share}%) behind keys with no PQ backup</div>` : ""}</div></div>
<div class="f">Market data provided by <b>CoinGecko</b> · onchain data from Solana RPC · a heuristic, not an audit</div></a></body></html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=900, s-maxage=900", "content-security-policy": "frame-ancestors *" },
  });
}
