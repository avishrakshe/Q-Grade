// Live grading for assets not in the snapshot (cached per mint for hours).
import { cacheLife } from "next/cache";
import { cg, marketCapOf, rateProgram, rateToken, type AssetRating, type MintInfo } from "@q-grade/core";
import { clients, registry } from "./clients";

export type LiveRating = (AssetRating & { mintInfo?: MintInfo; symbol: string | null; name: string | null }) | { error: string };

export async function liveRating(address: string): Promise<LiveRating> {
  "use cache";
  cacheLife("hours");
  try {
    const c = clients();
    const deps = { reader: c.reader, registry: await registry(), now: new Date() };
    const { tokens } = await cg.tokensMulti(c.cg, [address]);
    const td = tokens.get(address);
    try {
      const r = await rateToken(deps, address, marketCapOf(td?.data, td?.evidenceId ?? null));
      return { ...r, symbol: td?.data.attributes.symbol ?? null, name: td?.data.attributes.name ?? null };
    } catch {
      const r = await rateProgram(deps, address);
      return { ...r, symbol: null, name: null };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
