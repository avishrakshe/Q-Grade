// Embeddable SVG badge: "Q-Grade | BBB". Re-rendered from the snapshot or a cached live rating, so it stays current.
import { BAND_COLOR, band } from "@/lib/format";
import { ratingSummary } from "@/lib/rating";

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function GET(_req: Request, ctx: RouteContext<"/badge/[mint]">) {
  const { mint } = await ctx.params;
  const r = await ratingSummary(mint);
  const grade = "error" in r ? "?" : r.grade;
  const color = "error" in r ? "#8c8475" : BAND_COLOR[band(r.grade)];
  const label = "Q-Grade";
  const lw = 62;
  const vw = 14 + grade.length * 9;
  const w = lw + vw;
  const title = "error" in r ? "Q-Grade: not available" : `Q-Grade ${r.grade} for ${r.symbol ?? mint}: post-quantum readiness of its authority keys`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="22" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="${w}" height="22" rx="6"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="22" fill="#15110e"/><rect x="${lw}" width="${vw}" height="22" fill="${color}"/><rect width="${w}" height="22" fill="url(#s)"/></g>
<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" font-weight="bold">
<circle cx="10" cy="11" r="4" fill="none" stroke="#ffb547" stroke-width="1.8"/><path d="M12.6 13.6 15 16" stroke="#ffb547" stroke-width="1.8" stroke-linecap="round"/>
<text x="19" y="15" fill="#f6f0e8">${label}</text>
<text x="${lw + vw / 2}" y="15" fill="#140d08" text-anchor="middle">${esc(grade)}</text></g></svg>`;
  return new Response(svg, {
    headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=3600, s-maxage=3600", "access-control-allow-origin": "*" },
  });
}
