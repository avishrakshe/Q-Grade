import { snapshotReplacer } from "@q-grade/core";
import { getAsset } from "@/lib/data";
import { liveRating } from "@/lib/live";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(_req: Request, ctx: RouteContext<"/api/asset/[mint]">) {
  const { mint } = await ctx.params;
  if (!BASE58.test(mint)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  const snap = getAsset(mint);
  const body = snap ? { source: "snapshot", asset: snap } : { source: "live", asset: await liveRating(mint) };
  return new Response(JSON.stringify(body, snapshotReplacer), { headers: { "content-type": "application/json" } });
}
