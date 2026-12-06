import { checkWallet, gradeAsset, rateToken } from "@q-grade/core";
import { clients, registry } from "@/lib/clients";
import { getAsset } from "@/lib/data";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 5 * 60_000;

export async function GET(_req: Request, ctx: RouteContext<"/api/wallet/[address]">) {
  const { address } = await ctx.params;
  if (!BASE58.test(address)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < TTL) return Response.json(hit.body);

  try {
    const c = clients();
    const reg = await registry();
    const report = await checkWallet(
      {
        reader: c.reader,
        cg: c.cg,
        lookup: getAsset,
        maxLive: 5,
        rateLive: async (mint) => {
          const r = await rateToken({ reader: c.reader, registry: reg, now: new Date(), checkHistory: false }, mint);
          return { grade: gradeAsset(r.powers).grade, powers: r.powers };
        },
      },
      address,
    );
    cache.set(address, { at: Date.now(), body: report });
    return Response.json(report);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
