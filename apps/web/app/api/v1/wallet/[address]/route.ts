// Public JSON API (used by the Q-Shield app and the Q-Sentinel agent): wallet quantum exposure.
import { BASE58 } from "@/lib/report";
import { walletReport } from "@/lib/wallet";

const CORS = { "access-control-allow-origin": "*", "cache-control": "public, max-age=60" };

export async function GET(_req: Request, ctx: RouteContext<"/api/v1/wallet/[address]">) {
  const { address } = await ctx.params;
  if (!BASE58.test(address)) return Response.json({ error: "not a Solana address" }, { status: 400, headers: CORS });
  try {
    return Response.json({ ...(await walletReport(address)), attribution: "Data provided by CoinGecko (coingecko.com). Onchain data from Solana RPC." }, { headers: CORS });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502, headers: CORS });
  }
}
