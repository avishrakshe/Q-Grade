// Wallet exposure: every priced holding graded (snapshot first, then live for the most valuable unknown ones).
import { checkWallet, gradeAsset, rateToken, type WalletReport } from "@q-grade/core";
import { clients, registry } from "./clients";
import { getAsset } from "./data";

const cache = new Map<string, { at: number; body: WalletReport }>();
const TTL = 5 * 60_000;

export async function walletReport(address: string): Promise<WalletReport> {
  try {
    return await walletReportRaw(address);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/getTokenAccountsByOwner.*timed out/i.test(msg))
      throw new Error("The RPC timed out listing this address's token accounts. That happens for pool and program vaults holding thousands of tokens; try a regular wallet.");
    throw e;
  }
}

async function walletReportRaw(address: string): Promise<WalletReport> {
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < TTL) return hit.body;
  const c = clients();
  const reg = await registry();
  const report = await checkWallet(
    {
      reader: c.reader,
      cg: c.cg,
      lookup: getAsset,
      maxLive: 6,
      rateLive: async (mint) => {
        const r = await rateToken({ reader: c.reader, registry: reg, now: new Date(), checkHistory: false }, mint);
        return { grade: gradeAsset(r.powers).grade, powers: r.powers };
      },
    },
    address,
  );
  if (cache.size > 500) cache.clear();
  cache.set(address, { at: Date.now(), body: report });
  return report;
}
