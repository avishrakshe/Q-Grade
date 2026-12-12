// Newest Solana pools (CoinGecko megafilter, sorted by creation time) with each base token graded live from RPC.
import { cacheLife } from "next/cache";
import { cg, EmptyRegistry, marketCapOf, rateToken, stripNetwork, toNum, type Grade, type PowerType } from "@q-grade/core";
import { clients } from "./clients";

export interface Launch {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  pool: string;
  poolName: string;
  dex: string | null;
  createdAt: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  fdvUsd: number | null;
  grade: Grade;
  ktc: number | null;
  worstPower: PowerType | null;
  mintHolder: string;
  freezeHolder: string;
  /** a single key can still mint new supply */
  singleKeyMint: boolean;
  evidence: string[];
}

const LIMIT = 24;
/** a token the RPC can't resolve in time is left out of the feed rather than holding the page */
const RATE_TIMEOUT_MS = 12_000;

export async function latestLaunches(): Promise<{ launches: Launch[]; fetchedAt: string; error?: string }> {
  "use cache";
  cacheLife("minutes");
  const fetchedAt = new Date().toISOString();
  try {
    const c = clients();
    const mf = await cg.megafilterSolana(c.cg, { sort: "pool_created_at_desc", include: ["base_token", "dex"], reserveMinUsd: 5_000 });
    const tokenMeta = new Map((mf.data.included ?? []).map((t) => [t.attributes.address ?? stripNetwork(t.id) ?? "", t.attributes as Record<string, unknown>]));
    const seen = new Set<string>();
    const pools = mf.data.data.filter((p) => {
      const m = stripNetwork(p.relationships?.base_token?.data?.id);
      if (!m || m.startsWith("So1111") || seen.has(m)) return false;
      seen.add(m);
      return true;
    });
    const page2 =
      pools.length < LIMIT
        ? await cg.megafilterSolana(c.cg, { sort: "pool_created_at_desc", include: ["base_token", "dex"], reserveMinUsd: 5_000, page: 2 }).catch(() => null)
        : null;
    for (const t of page2?.data.included ?? []) tokenMeta.set(t.attributes.address ?? stripNetwork(t.id) ?? "", t.attributes as Record<string, unknown>);
    for (const p of page2?.data.data ?? []) {
      const m = stripNetwork(p.relationships?.base_token?.data?.id);
      if (m && !m.startsWith("So1111") && !seen.has(m)) {
        seen.add(m);
        pools.push(p);
      }
    }
    const picked = pools.slice(0, LIMIT);
    const mints = picked.map((p) => stripNetwork(p.relationships!.base_token!.data!.id)!);
    const { tokens } = await cg.tokensMulti(c.cg, mints);
    const deps = { reader: c.reader, registry: new EmptyRegistry(), now: new Date(), checkHistory: false };

    const launches: Launch[] = [];
    // rate in small parallel batches to stay friendly to the RPC
    for (let i = 0; i < picked.length; i += 6) {
      const batch = picked.slice(i, i + 6);
      const rated = await Promise.all(
        batch.map(async (p) => {
          const mint = stripNetwork(p.relationships!.base_token!.data!.id)!;
          const td = tokens.get(mint);
          const meta = tokenMeta.get(mint);
          const r = await Promise.race([
            rateToken(deps, mint, marketCapOf(td?.data, td?.evidenceId ?? null)).catch(() => null),
            new Promise<null>((res) => setTimeout(() => res(null), RATE_TIMEOUT_MS)),
          ]);
          if (!r) return null;
          const kind = (t: PowerType) => r.powers.find((x) => x.type === t)?.authority.kind ?? "none";
          const launch: Launch = {
            mint,
            symbol: td?.data.attributes.symbol ?? (meta?.symbol as string | undefined) ?? null,
            name: td?.data.attributes.name ?? (meta?.name as string | undefined) ?? null,
            imageUrl: td?.data.attributes.image_url ?? (meta?.image_url as string | undefined) ?? null,
            pool: p.attributes.address,
            poolName: p.attributes.name,
            dex: p.relationships?.dex?.data?.id ?? null,
            createdAt: p.attributes.pool_created_at ?? null,
            reserveUsd: toNum(p.attributes.reserve_in_usd),
            volume24hUsd: toNum(p.attributes.volume_usd?.h24),
            fdvUsd: toNum(p.attributes.fdv_usd),
            grade: r.grade,
            ktc: r.ktc === Infinity ? null : r.ktc,
            worstPower: r.worstPower,
            mintHolder: kind("mint"),
            freezeHolder: kind("freeze"),
            singleKeyMint: r.powers.some((x) => x.type === "mint" && x.authority.ktc === 1),
            evidence: [mf.evidenceId, r.mintInfo.evidenceId, ...(td ? [td.evidenceId] : [])],
          };
          return launch;
        }),
      );
      for (const x of rated) if (x) launches.push(x);
    }
    // don't keep an empty feed for minutes if every live rating failed
    if (!launches.length) cacheLife("seconds");
    return { launches, fetchedAt, error: launches.length ? undefined : `none of ${picked.length} new tokens could be graded from Solana RPC in time` };
  } catch (e) {
    cacheLife("seconds");
    return { launches: [], fetchedAt, error: e instanceof Error ? e.message : String(e) };
  }
}
