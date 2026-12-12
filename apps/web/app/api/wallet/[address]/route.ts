import { BASE58 } from "@/lib/report";
import { walletReport } from "@/lib/wallet";

export async function GET(_req: Request, ctx: RouteContext<"/api/wallet/[address]">) {
  const { address } = await ctx.params;
  if (!BASE58.test(address)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  try {
    return Response.json(await walletReport(address));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
