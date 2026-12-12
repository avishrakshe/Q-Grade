// Public JSON API: Quantum Exposure Report for a Solana token mint or program id.
import { BASE58, reportFor } from "@/lib/report";

const CORS = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/report/[mint]">) {
  const { mint } = await ctx.params;
  if (!BASE58.test(mint)) return Response.json({ error: "not a Solana address" }, { status: 400, headers: CORS });
  const r = await reportFor(mint);
  if ("error" in r) return Response.json(r, { status: 502, headers: CORS });
  return Response.json({ ...r, attribution: "Data provided by CoinGecko (coingecko.com). Onchain data from Solana RPC." }, { headers: CORS });
}
