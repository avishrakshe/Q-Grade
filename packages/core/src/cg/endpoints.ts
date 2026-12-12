// Typed CoinGecko endpoints. Paths, params, batch limits and plan tiers checked against
// docs.coingecko.com/reference/*.md on 2026-12-07; shapes checked against live responses.
// Schemas are loose: they assert the fields Q-Grade reads and pass the rest through.
import { z } from "zod";
import { TTL } from "../cache";
import type { CgClient, CgResult } from "./client";

const NET = "solana";
const numStr = z.union([z.string(), z.number()]).nullable().optional();

/** Parse CoinGecko numeric strings. Returns null for missing / non-finite values — never 0. */
export function toNum(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

const relId = z.looseObject({ data: z.looseObject({ id: z.string(), type: z.string() }).nullable().optional() });

// ---------- Onchain pools (megafilter, token pools, category pools) ----------
export const PoolSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  attributes: z.looseObject({
    address: z.string(),
    name: z.string(),
    base_token_price_usd: numStr,
    fdv_usd: numStr,
    market_cap_usd: numStr,
    reserve_in_usd: numStr,
    volume_usd: z.looseObject({ h24: numStr }).optional(),
    pool_created_at: z.string().nullable().optional(),
    price_change_percentage: z.looseObject({ h24: numStr }).nullable().optional(),
  }),
  relationships: z
    .looseObject({ base_token: relId.optional(), quote_token: relId.optional(), dex: relId.optional() })
    .optional(),
});
export const IncludedSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  attributes: z.looseObject({
    address: z.string().optional(),
    name: z.string().optional(),
    symbol: z.string().optional(),
    decimals: z.number().nullable().optional(),
    coingecko_coin_id: z.string().nullable().optional(),
  }),
});
export const PoolListSchema = z.looseObject({
  data: z.array(PoolSchema),
  included: z.array(IncludedSchema).optional(),
});
export type Pool = z.infer<typeof PoolSchema>;
export type PoolList = z.infer<typeof PoolListSchema>;

/** "solana_<address>" -> "<address>" */
export function stripNetwork(id: string | undefined | null): string | null {
  if (!id) return null;
  return id.startsWith(`${NET}_`) ? id.slice(NET.length + 1) : id;
}

export type MegafilterSort =
  | "h24_volume_usd_desc"
  | "reserve_in_usd_desc"
  | "h24_tx_count_desc"
  | "fdv_usd_desc"
  | "h24_trending"
  | "pool_created_at_desc";

/** GET /onchain/pools/megafilter (Analyst+). 20 pools/page. `dexes` only valid with a single network. */
export function megafilterSolana(
  cg: CgClient,
  opts: {
    page?: number;
    sort?: MegafilterSort;
    dexes?: string[];
    include?: ("base_token" | "quote_token" | "dex")[];
    reserveMinUsd?: number;
    volumeMinUsd?: number;
    checks?: ("good_gt_score" | "on_coingecko" | "has_social")[];
  } = {},
): Promise<CgResult<PoolList>> {
  return cg.get(
    "/onchain/pools/megafilter",
    {
      networks: NET,
      page: opts.page ?? 1,
      sort: opts.sort ?? "h24_volume_usd_desc",
      dexes: opts.dexes?.join(","),
      include: (opts.include ?? ["base_token", "dex"]).join(","),
      reserve_in_usd_min: opts.reserveMinUsd,
      h24_volume_usd_min: opts.volumeMinUsd,
      checks: opts.checks?.join(","),
    },
    PoolListSchema,
    TTL.default,
  );
}

/** GET /onchain/networks/solana/tokens/{address}/pools — 20/page */
export function tokenPools(cg: CgClient, address: string, page = 1): Promise<CgResult<PoolList>> {
  return cg.get(
    `/onchain/networks/${NET}/tokens/${address}/pools`,
    { page, include: "dex" },
    PoolListSchema,
    TTL.default,
  );
}

// ---------- Token info ----------
export const TokenInfoSchema = z.looseObject({
  data: z.looseObject({
    id: z.string(),
    attributes: z.looseObject({
      address: z.string(),
      name: z.string().nullable(),
      symbol: z.string().nullable(),
      decimals: z.number().nullable().optional(),
      image_url: z.string().nullable().optional(),
      coingecko_coin_id: z.string().nullable().optional(),
      gt_score: z.number().nullable().optional(),
      gt_verified: z.boolean().nullable().optional(),
      is_honeypot: z.union([z.string(), z.boolean()]).nullable().optional(),
      developer_holding_percentage: numStr,
      categories: z.array(z.string()).nullable().optional(),
      gt_category_ids: z.array(z.string()).nullable().optional(),
      holders: z
        .looseObject({
          count: z.number().nullable().optional(),
          distribution_percentage: z.record(z.string(), numStr).nullable().optional(),
        })
        .nullable()
        .optional(),
      /** NOTE: "yes" / "no" flags, not addresses. Addresses come from RPC. */
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      developer_address: z.string().nullable().optional(),
    }),
  }),
});
export type TokenInfo = z.infer<typeof TokenInfoSchema>;

/** GET /onchain/networks/solana/tokens/{address}/info */
export function tokenInfo(cg: CgClient, address: string): Promise<CgResult<TokenInfo>> {
  return cg.get(`/onchain/networks/${NET}/tokens/${address}/info`, {}, TokenInfoSchema, TTL.tokenInfo);
}

// ---------- Top holders (Analyst+, Solana max 40) ----------
export const TopHoldersSchema = z.looseObject({
  data: z.looseObject({
    attributes: z.looseObject({
      last_updated_at: z.string().nullable().optional(),
      holders: z.array(
        z.looseObject({
          rank: z.number(),
          address: z.string(),
          label: z.string().nullable().optional(),
          amount: numStr,
          percentage: numStr,
          value: numStr,
        }),
      ),
    }),
  }),
});
export type TopHolders = z.infer<typeof TopHoldersSchema>;

export function topHolders(cg: CgClient, address: string, holders = 40): Promise<CgResult<TopHolders>> {
  return cg.get(
    `/onchain/networks/${NET}/tokens/${address}/top_holders`,
    { holders: Math.min(holders, 40) },
    TopHoldersSchema,
    TTL.tokenInfo,
  );
}

// ---------- Tokens multi (Analyst: up to 50 addresses) ----------
export const TokenDataSchema = z.looseObject({
  id: z.string(),
  attributes: z.looseObject({
    address: z.string(),
    name: z.string().nullable(),
    symbol: z.string().nullable(),
    decimals: z.number().nullable().optional(),
    image_url: z.string().nullable().optional(),
    coingecko_coin_id: z.string().nullable().optional(),
    price_usd: numStr,
    fdv_usd: numStr,
    market_cap_usd: numStr,
    total_reserve_in_usd: numStr,
    normalized_total_supply: numStr,
    volume_usd: z.looseObject({ h24: numStr }).optional(),
  }),
});
export const TokensMultiSchema = z.looseObject({ data: z.array(TokenDataSchema) });
export type TokenData = z.infer<typeof TokenDataSchema>;

export const TOKENS_MULTI_MAX = 50;

/** GET /onchain/networks/solana/tokens/multi/{addresses}. Batches of 50; missing addresses are omitted. */
export async function tokensMulti(
  cg: CgClient,
  addresses: string[],
): Promise<{ tokens: Map<string, { data: TokenData; evidenceId: string }> }> {
  const tokens = new Map<string, { data: TokenData; evidenceId: string }>();
  const batches = chunk([...new Set(addresses)], TOKENS_MULTI_MAX);
  const results = await Promise.all(
    batches.map((b) =>
      cg.get(`/onchain/networks/${NET}/tokens/multi/${b.join(",")}`, {}, TokensMultiSchema, TTL.price),
    ),
  );
  for (const r of results)
    for (const t of r.data.data) tokens.set(t.attributes.address, { data: t, evidenceId: r.evidenceId });
  return { tokens };
}

/**
 * Value exposed on Solana, labelled. Never invents a value.
 * - market_cap: CoinGecko market cap, when it is not larger than Solana supply × price
 * - solana_supply: CoinGecko's verified market cap counts every chain (e.g. USDC); a Solana mint
 *   authority only controls Solana supply, so we use Solana supply × price (= onchain fdv_usd)
 * - fdv: no market cap available; FDV used and labelled
 */
export function marketCapOf(
  t: TokenData | undefined,
  evidenceId: string | null,
): {
  usd: number | null;
  basis: "market_cap" | "fdv" | "solana_supply" | null;
  evidenceId: string | null;
  note?: string;
} {
  if (!t) return { usd: null, basis: null, evidenceId: null };
  const mc = toNum(t.attributes.market_cap_usd);
  const fdv = toNum(t.attributes.fdv_usd);
  if (mc !== null && mc > 0) {
    if (fdv !== null && fdv > 0 && mc > fdv * 1.01) return { usd: fdv, basis: "solana_supply", evidenceId };
    return { usd: mc, basis: "market_cap", evidenceId };
  }
  if (fdv !== null && fdv > 0) {
    // No verified market cap: FDV is price × raw supply. For thin tokens with huge supplies that number is meaningless,
    // so above FDV_MAX_LIQUIDITY_MULTIPLE × onchain liquidity we report it as unknown instead of using it.
    const reserve = toNum(t.attributes.total_reserve_in_usd);
    if (reserve === null || fdv > reserve * FDV_MAX_LIQUIDITY_MULTIPLE)
      return {
        usd: null,
        basis: "fdv",
        evidenceId,
        note: `FDV ${fdv.toExponential(2)} USD not credible against ${reserve === null ? "unknown" : reserve.toFixed(0)} USD liquidity`,
      };
    return { usd: fdv, basis: "fdv", evidenceId };
  }
  return { usd: null, basis: null, evidenceId };
}

/** FDV (no CoinGecko market cap) is only used as exposed value when it is at most this multiple of pool liquidity. */
export const FDV_MAX_LIQUIDITY_MULTIPLE = 1000;

// ---------- Coins list with platforms (one call: coin id -> Solana mint) ----------
export const CoinListSchema = z.array(
  z.looseObject({
    id: z.string(),
    symbol: z.string(),
    name: z.string(),
    platforms: z.record(z.string(), z.string().nullable()).optional(),
  }),
);
/** GET /coins/list?include_platform=true -> Map coinId -> Solana mint */
export async function solanaMintsByCoinId(cg: CgClient): Promise<{ map: Map<string, string>; evidenceId: string }> {
  const r = await cg.get("/coins/list", { include_platform: true }, CoinListSchema, TTL.tokenInfo);
  const map = new Map<string, string>();
  for (const c of r.data) {
    const m = c.platforms?.solana;
    if (m) map.set(c.id, m.trim());
  }
  return { map, evidenceId: r.evidenceId };
}

// ---------- Simple token price (Analyst: up to 100 addresses) ----------
export const TokenPriceSchema = z.looseObject({
  data: z.looseObject({
    attributes: z.looseObject({
      token_prices: z.record(z.string(), numStr),
      market_cap_usd: z.record(z.string(), numStr).optional(),
      total_reserve_in_usd: z.record(z.string(), numStr).optional(),
    }),
  }),
});
export const TOKEN_PRICE_MAX = 100;

export async function tokenPrice(
  cg: CgClient,
  addresses: string[],
): Promise<Map<string, { usd: number | null; evidenceId: string }>> {
  const out = new Map<string, { usd: number | null; evidenceId: string }>();
  const batches = chunk([...new Set(addresses)], TOKEN_PRICE_MAX);
  // a few batches in flight at once: big wallets hold hundreds of mints
  for (let i = 0; i < batches.length; i += 4) {
    const results = await Promise.all(
      batches.slice(i, i + 4).map((b) =>
        cg.get(
          `/onchain/simple/networks/${NET}/token_price/${b.join(",")}`,
          { include_market_cap: true, mcap_fdv_fallback: false, include_total_reserve_in_usd: true },
          TokenPriceSchema,
          TTL.price,
        ),
      ),
    );
    for (const r of results)
      for (const [addr, p] of Object.entries(r.data.data.attributes.token_prices)) out.set(addr, { usd: toNum(p), evidenceId: r.evidenceId });
  }
  return out;
}

// ---------- Onchain categories (Analyst+) ----------
export const OnchainCategoriesSchema = z.looseObject({
  data: z.array(
    z.looseObject({
      id: z.string(),
      attributes: z.looseObject({
        name: z.string(),
        reserve_in_usd: numStr,
        fdv_usd: numStr,
        h24_volume_usd: numStr,
      }),
    }),
  ),
});
export function onchainCategories(cg: CgClient, page = 1) {
  return cg.get("/onchain/categories", { page }, OnchainCategoriesSchema, TTL.tokenInfo);
}
export function categoryPools(cg: CgClient, categoryId: string, page = 1) {
  return cg.get(
    `/onchain/categories/${categoryId}/pools`,
    { page, include: "base_token,dex" },
    PoolListSchema,
    TTL.default,
  );
}

// ---------- Coins (aggregated) ----------
export const CoinMarketSchema = z.looseObject({
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  current_price: z.number().nullable(),
  market_cap: z.number().nullable(),
  fully_diluted_valuation: z.number().nullable().optional(),
  total_volume: z.number().nullable().optional(),
  last_updated: z.string().nullable().optional(),
  image: z.string().nullable().optional(),
  price_change_percentage_24h: z.number().nullable().optional(),
  price_change_percentage_7d_in_currency: z.number().nullable().optional(),
  sparkline_in_7d: z.looseObject({ price: z.array(z.number().nullable()) }).nullable().optional(),
});
/** GET /coins/markets. With sparkline: 7-day hourly prices + 7d change, for the index table. */
export function coinsMarkets(
  cg: CgClient,
  opts: { category?: string; ids?: string[]; page?: number; perPage?: number; sparkline?: boolean },
) {
  return cg.get(
    "/coins/markets",
    {
      vs_currency: "usd",
      category: opts.category,
      ids: opts.ids?.join(","),
      per_page: opts.perPage ?? 250,
      page: opts.page ?? 1,
      sparkline: opts.sparkline ? true : undefined,
      price_change_percentage: opts.sparkline ? "7d" : undefined,
    },
    z.array(CoinMarketSchema),
    TTL.price,
  );
}

export const CoinDetailSchema = z.looseObject({
  id: z.string(),
  symbol: z.string(),
  name: z.string(),
  platforms: z.record(z.string(), z.string().nullable()).optional(),
  detail_platforms: z
    .record(z.string(), z.looseObject({ contract_address: z.string().nullable().optional() }).nullable())
    .optional(),
  categories: z.array(z.string().nullable()).optional(),
  market_data: z.looseObject({ market_cap: z.record(z.string(), z.number().nullable()).optional() }).optional(),
});
/** GET /coins/{id} — used for platforms.solana (mint address) */
export function coinDetail(cg: CgClient, id: string) {
  return cg.get(
    `/coins/${id}`,
    { localization: false, tickers: false, market_data: true, sparkline: false },
    CoinDetailSchema,
    TTL.tokenInfo,
  );
}

export const CoinCategorySchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  market_cap: z.number().nullable().optional(),
  volume_24h: z.number().nullable().optional(),
});
export function coinsCategories(cg: CgClient) {
  return cg.get("/coins/categories", {}, z.array(CoinCategorySchema), TTL.tokenInfo);
}

// ---------- Public treasury ----------
export const TreasuryListSchema = z.looseObject({
  total_holdings: z.number().nullable().optional(),
  total_value_usd: z.number().nullable().optional(),
  companies: z.array(
    z.looseObject({
      name: z.string(),
      symbol: z.string().nullable().optional(),
      country: z.string().nullable().optional(),
      total_holdings: z.number().nullable(),
      total_entry_value_usd: z.number().nullable().optional(),
      total_current_value_usd: z.number().nullable().optional(),
    }),
  ),
});
/** GET /companies/public_treasury/solana */
export function treasuriesSolana(cg: CgClient) {
  return cg.get("/companies/public_treasury/solana", {}, TreasuryListSchema, TTL.tokenInfo);
}
export function treasuryEntity(cg: CgClient, entityId: string) {
  return cg.get(`/public_treasury/${entityId}`, {}, z.looseObject({}), TTL.tokenInfo);
}
export function treasuryTx(cg: CgClient, entityId: string, page = 1) {
  return cg.get(
    `/public_treasury/${entityId}/transaction_history`,
    { page, coin_ids: "solana" },
    z.looseObject({}),
    TTL.tokenInfo,
  );
}

// ---------- Charts & FX ----------
export const MarketChartSchema = z.looseObject({
  prices: z.array(z.tuple([z.number(), z.number().nullable()])),
  market_caps: z.array(z.tuple([z.number(), z.number().nullable()])),
});
export function marketChart(cg: CgClient, id: string, days: number | "max") {
  return cg.get(`/coins/${id}/market_chart`, { vs_currency: "usd", days }, MarketChartSchema, TTL.tokenInfo);
}

export const FxSchema = z.looseObject({
  "usd-coin": z.looseObject({ usd: z.number(), inr: z.number() }),
});
/** USD -> INR via USDC's INR quote. */
export async function fx(cg: CgClient): Promise<{ usdInr: number; evidenceId: string }> {
  const r = await cg.get("/simple/price", { ids: "usd-coin", vs_currencies: "usd,inr" }, FxSchema, TTL.price);
  const c = r.data["usd-coin"];
  return { usdInr: c.inr / c.usd, evidenceId: r.evidenceId };
}
