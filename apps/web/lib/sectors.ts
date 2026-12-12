// CoinGecko category membership for sector views: /coins/markets?category=<id> (top 500 by market cap per category),
// intersected with the rated Solana assets by CoinGecko coin id.
import { cacheLife } from "next/cache";
import { cg } from "@q-grade/core";
import { clients } from "./clients";

export const CG_SECTORS = [
  { id: "stablecoins", name: "Stablecoins" },
  { id: "solana-meme-coins", name: "Solana memes" },
  { id: "decentralized-finance-defi", name: "DeFi" },
  { id: "liquid-staking-tokens", name: "Liquid staking" },
  { id: "real-world-assets-rwa", name: "Real-world assets" },
  { id: "tokenized-stock", name: "Tokenized stocks" },
  { id: "artificial-intelligence", name: "AI" },
  { id: "depin", name: "DePIN" },
] as const;

export async function sectorMembers(): Promise<{ members: Record<string, string[]>; evidence: Record<string, string>; error?: string }> {
  "use cache";
  cacheLife("hours");
  const members: Record<string, string[]> = {};
  const evidence: Record<string, string> = {};
  try {
    const c = clients();
    await Promise.all(
      CG_SECTORS.map(async (s) => {
        const ids: string[] = [];
        for (const page of [1, 2]) {
          const r = await cg.coinsMarkets(c.cg, { category: s.id, perPage: 250, page }).catch(() => null);
          if (!r) break;
          evidence[s.id] ??= r.evidenceId;
          ids.push(...r.data.map((m) => m.id));
          if (r.data.length < 250) break;
        }
        members[s.id] = ids;
      }),
    );
    return { members, evidence };
  } catch (e) {
    cacheLife("minutes");
    return { members, evidence, error: e instanceof Error ? e.message : String(e) };
  }
}
