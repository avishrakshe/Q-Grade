import {
  cg,
  solanaMintsByCoinId,
  stripNetwork,
  toNum,
  type AssetSource,
  type CgClient,
  type SolanaReader,
} from "@q-grade/core";

export interface UniverseToken {
  address: string;
  sources: Set<AssetSource>;
  coingeckoId?: string;
  name?: string;
  symbol?: string;
}

export interface SampledPool {
  address: string;
  dexId: string;
  reserveUsd: number | null;
  evidenceId: string;
}

export interface Universe {
  tokens: Map<string, UniverseToken>;
  pools: SampledPool[];
  log: string[];
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function addToken(u: Universe, address: string, source: AssetSource, extra: Partial<UniverseToken> = {}) {
  if (!BASE58.test(address)) return;
  const t = u.tokens.get(address) ?? { address, sources: new Set<AssetSource>() };
  t.sources.add(source);
  t.coingeckoId ??= extra.coingeckoId;
  t.name ??= extra.name;
  t.symbol ??= extra.symbol;
  u.tokens.set(address, t);
}

/**
 * Universe = major stablecoins + xStocks (CoinGecko categories, mapped to Solana mints via
 * /coins/list?include_platform) + top Solana tokens by 24h volume from the pool megafilter.
 */
export async function buildUniverse(
  client: CgClient,
  opts: { megafilterTarget: number; maxPages: number; minReserveUsd: number },
): Promise<Universe> {
  const u: Universe = { tokens: new Map(), pools: [], log: [] };
  const { map: mintById } = await solanaMintsByCoinId(client);
  u.log.push(`coins/list: ${mintById.size} coins with a Solana mint`);

  for (const [category, source] of [
    ["stablecoins", "stablecoin"],
    ["xstocks-ecosystem", "xstock"],
  ] as const) {
    let n = 0;
    for (let page = 1; page <= 2; page++) {
      const r = await cg.coinsMarkets(client, { category, page, perPage: 250 });
      for (const c of r.data) {
        const mint = mintById.get(c.id);
        if (mint && (c.market_cap ?? 0) > 0) {
          addToken(u, mint, source, { coingeckoId: c.id, name: c.name, symbol: c.symbol.toUpperCase() });
          n++;
        }
      }
      if (r.data.length < 250) break;
    }
    u.log.push(`${category}: ${n} with a Solana mint`);
  }

  const before = u.tokens.size;
  for (let page = 1; page <= opts.maxPages; page++) {
    const r = await cg.megafilterSolana(client, {
      page,
      sort: "h24_volume_usd_desc",
      reserveMinUsd: opts.minReserveUsd,
      include: ["base_token", "dex"],
    });
    if (!r.data.data.length) break;
    const included = new Map((r.data.included ?? []).map((i) => [i.id, i]));
    for (const p of r.data.data) {
      const dexId = p.relationships?.dex?.data?.id;
      if (dexId) u.pools.push({ address: p.attributes.address, dexId, reserveUsd: toNum(p.attributes.reserve_in_usd), evidenceId: r.evidenceId });
      const baseId = p.relationships?.base_token?.data?.id;
      const base = stripNetwork(baseId);
      const inc = baseId ? included.get(baseId) : undefined;
      if (base)
        addToken(u, base, "megafilter", {
          name: inc?.attributes.name,
          symbol: inc?.attributes.symbol,
          coingeckoId: inc?.attributes.coingecko_coin_id ?? undefined,
        });
    }
    if (u.tokens.size - before >= opts.megafilterTarget) break;
  }
  u.log.push(`megafilter: ${u.tokens.size - before} new tokens from ${u.pools.length} pools`);
  return u;
}

/** dex_id -> program, established by reading the owner program of a real pool account. */
export async function mapDexIdsToPrograms(
  reader: SolanaReader,
  pools: SampledPool[],
): Promise<Map<string, { programId: string; poolAddress: string; evidenceId: string }>> {
  const out = new Map<string, { programId: string; poolAddress: string; evidenceId: string }>();
  const firstByDex = new Map<string, SampledPool>();
  for (const p of pools) if (!firstByDex.has(p.dexId)) firstByDex.set(p.dexId, p);
  for (const [dexId, p] of firstByDex) {
    try {
      const acc = await reader.getAccount(p.address, { encoding: "base64", dataSlice: { offset: 0, length: 0 } });
      if (acc.value && !acc.value.executable) out.set(dexId, { programId: acc.value.owner, poolAddress: p.address, evidenceId: acc.evidenceId });
    } catch {
      /* unmapped: left out, never guessed */
    }
  }
  return out;
}
