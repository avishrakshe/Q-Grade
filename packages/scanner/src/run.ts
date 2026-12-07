// pnpm scan [--target 400] [--pages 60] [--min-reserve 25000] [--concurrency 3] [--no-history]
// Universe -> resolve -> grade -> data/snapshots/YYYY-MM-DD.json + latest.json (+ evidence file)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pLimit from "p-limit";
import {
  CgClient,
  DEFAULT_REGISTRY_PROGRAM_ID,
  DedupeTransport,
  EmptyRegistry,
  loadDevnetRegistry,
  type RegistrySource,
  EvidenceStore,
  HttpTransport,
  PQ_DEADLINE_ISO,
  SolanaReader,
  cg,
  computeTotals,
  marketCapOf,
  rateProgram,
  rateToken,
  redactUrl,
  requireCgKey,
  resolveRpcUrl,
  snapshotReplacer,
  toNum,
  type AssetSource,
  type CgTokenMeta,
  type DexEntry,
  type Snapshot,
  type SnapshotAsset,
} from "@q-grade/core";
import { DiskCache, DiskRpcTransport, loadRepoEnv } from "@q-grade/core/node";
import { buildUniverse, mapDexIdsToPrograms } from "./universe";

const argv = process.argv.slice(2);
const arg = (name: string, d: number) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : d;
};
const checkHistory = !argv.includes("--no-history");

const root = loadRepoEnv();
const evidence = new EvidenceStore();
const client = new CgClient({
  apiKey: requireCgKey(process.env),
  baseUrl: process.env.COINGECKO_BASE_URL,
  evidence,
  cache: new DiskCache(join(root, "data", "cache", "cg")),
});
const { url, isPublic } = resolveRpcUrl(process.env);
const transport = new DedupeTransport(
  new DiskRpcTransport(
    new HttpTransport(url, isPublic ? { perSecond: 4, concurrency: 3, heavyPerSecond: 1 } : { perSecond: 8, concurrency: 5, heavyPerSecond: 4 }),
    join(root, "data", "cache", "rpc"),
  ),
);
const reader = new SolanaReader(transport, evidence);
const now = new Date();
const log = (s: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

log(`RPC ${redactUrl(url)}${isPublic ? " (public, rate-limited)" : ""}; history checks ${checkHistory ? "on" : "off"}`);

// 0) PQ backup registry (devnet prototype). Never cached: registrations change.
const registryRpc = process.env.DEVNET_RPC_URL || "https://api.devnet.solana.com";
const registryProgram = process.env.NEXT_PUBLIC_REGISTRY_PROGRAM_ID || DEFAULT_REGISTRY_PROGRAM_ID;
let registry: RegistrySource = new EmptyRegistry();
try {
  const devReader = new SolanaReader(new HttpTransport(registryRpc, { perSecond: 2, concurrency: 1 }), evidence);
  const r = await loadDevnetRegistry(devReader, registryProgram);
  registry = r.registry;
  log(`registry ${registry.name}`);
} catch (e) {
  log(`registry unavailable (${e instanceof Error ? e.message : e}); no key treated as protected`);
}
const deps = { reader, registry, now, checkHistory };

// 1) universe
const universe = await buildUniverse(client, {
  megafilterTarget: arg("target", 400),
  maxPages: arg("pages", 60),
  minReserveUsd: arg("min-reserve", 25_000),
});
universe.log.forEach((l) => log(l));

// 2) DEX programs: seed list + programs discovered from real pool owners
const seed = JSON.parse(readFileSync(join(root, "data", "dex-programs.json"), "utf8")) as {
  programs: { name: string; programId: string }[];
};
const dexMap = await mapDexIdsToPrograms(reader, universe.pools);
const dexes = new Map<string, DexEntry>();
for (const p of seed.programs)
  dexes.set(p.programId, { name: p.name, programId: p.programId, dexIds: [], sampledLiquidityUsd: 0, sampledPools: 0, liquidityEvidence: [], mappingEvidence: [] });
for (const [dexId, m] of dexMap) {
  const d = dexes.get(m.programId) ?? {
    name: dexId,
    programId: m.programId,
    dexIds: [],
    sampledLiquidityUsd: 0,
    sampledPools: 0,
    liquidityEvidence: [],
    mappingEvidence: [],
  };
  d.dexIds.push(dexId);
  d.mappingEvidence.push(m.evidenceId);
  dexes.set(m.programId, d);
}
const dexByDexId = new Map([...dexes.values()].flatMap((d) => d.dexIds.map((id) => [id, d] as const)));
const seenPool = new Set<string>();
for (const p of universe.pools) {
  const d = dexByDexId.get(p.dexId);
  if (!d || seenPool.has(p.address) || p.reserveUsd === null) continue;
  seenPool.add(p.address);
  d.sampledLiquidityUsd += p.reserveUsd;
  d.sampledPools++;
  if (!d.liquidityEvidence.includes(p.evidenceId)) d.liquidityEvidence.push(p.evidenceId);
}
log(`dex ids mapped to programs: ${dexMap.size}; programs to rate: ${dexes.size}`);

// 3) CoinGecko token data (batches of 50) + token info (flags, categories, gt score)
const candidates = [...universe.tokens.keys()];
const { tokens: tokenData } = await cg.tokensMulti(client, candidates);
log(`tokens/multi: ${tokenData.size}/${candidates.length} found on CoinGecko onchain`);
// Tokens that only came from the megafilter must carry real liquidity themselves (pool filters alone let dust through).
const minReserve = arg("min-reserve", 25_000);
const mints = candidates.filter((m) => {
  const u = universe.tokens.get(m)!;
  if ([...u.sources].some((s) => s !== "megafilter")) return true;
  const reserve = toNum(tokenData.get(m)?.data.attributes.total_reserve_in_usd);
  return reserve !== null && reserve >= minReserve;
});
log(`universe after liquidity filter: ${mints.length} tokens (${candidates.length - mints.length} megafilter-only tokens under $${minReserve} liquidity dropped)`);

const infoLimit = pLimit(8);
const infos = new Map<string, Awaited<ReturnType<typeof cg.tokenInfo>>>();
await Promise.all(
  mints.map((m) =>
    infoLimit(async () => {
      try {
        infos.set(m, await cg.tokenInfo(client, m));
      } catch {
        /* not indexed: no metadata, nothing invented */
      }
    }),
  ),
);
log(`token info: ${infos.size}/${mints.length}`);

function cgMeta(mint: string): CgTokenMeta | null {
  const td = tokenData.get(mint);
  const info = infos.get(mint);
  if (!td && !info) return null;
  const a = td?.data.attributes;
  const i = info?.data.data.attributes;
  return {
    name: a?.name ?? i?.name ?? null,
    symbol: a?.symbol ?? i?.symbol ?? null,
    imageUrl: a?.image_url ?? i?.image_url ?? null,
    coingeckoId: a?.coingecko_coin_id ?? i?.coingecko_coin_id ?? null,
    priceUsd: toNum(a?.price_usd),
    volume24hUsd: toNum(a?.volume_usd?.h24),
    reserveUsd: toNum(a?.total_reserve_in_usd),
    gtScore: i?.gt_score ?? null,
    holders: i?.holders?.count ?? null,
    categories: [...(i?.categories ?? []), ...(i?.gt_category_ids ?? [])],
    cgMintAuthority: i?.mint_authority ?? null,
    cgFreezeAuthority: i?.freeze_authority ?? null,
    evidence: [td?.evidenceId, info?.evidenceId].filter((x): x is string => !!x),
  };
}

// 4) rate everything
const limit = pLimit(arg("concurrency", isPublic ? 3 : 8));
const TIMEOUT_MS = 180_000;
const withTimeout = <T>(p: Promise<T>) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), TIMEOUT_MS))]);

let done = 0;
const total = mints.length + dexes.size;
const assets: SnapshotAsset[] = [];

const tokenJobs = mints.map((mint) =>
  limit(async () => {
    const u = universe.tokens.get(mint)!;
    const meta = cgMeta(mint);
    const td = tokenData.get(mint);
    const base = {
      name: meta?.name ?? u.name ?? null,
      symbol: meta?.symbol ?? u.symbol ?? null,
      sources: [...u.sources] as AssetSource[],
      cg: meta,
    };
    try {
      const r = await withTimeout(rateToken(deps, mint, marketCapOf(td?.data, td?.evidenceId ?? null)));
      const { mintInfo, ratedAt: _ratedAt, ...rest } = r;
      const { mint: _m, ...token } = mintInfo;
      const crossCheck: string[] = [];
      const flag = (v: string | null | undefined) => (v === "yes" ? true : v === "no" ? false : null);
      const cgMint = flag(meta?.cgMintAuthority);
      const cgFreeze = flag(meta?.cgFreezeAuthority);
      if (cgMint !== null && cgMint !== (mintInfo.mintAuthority !== null))
        crossCheck.push(`CoinGecko says mint authority "${meta?.cgMintAuthority}", RPC says ${mintInfo.mintAuthority ? "set" : "none"}`);
      if (cgFreeze !== null && cgFreeze !== (mintInfo.freezeAuthority !== null))
        crossCheck.push(`CoinGecko says freeze authority "${meta?.cgFreezeAuthority}", RPC says ${mintInfo.freezeAuthority ? "set" : "none"}`);
      assets.push({ ...rest, ...base, token, crossCheck });
    } catch (e) {
      assets.push({
        ...base,
        asset: mint,
        assetType: "token",
        grade: "NR",
        ktc: null,
        worstPower: null,
        powers: [],
        marketCap: marketCapOf(td?.data, td?.evidenceId ?? null),
        qamcUsd: null,
        valueAtRiskUsd: null,
        token: null,
        crossCheck: [],
        error: e instanceof Error ? e.message.slice(0, 200) : String(e),
      });
    }
    if (++done % 25 === 0 || done === total) log(`rated ${done}/${total}`);
  }),
);

const programJobs = [...dexes.values()].map((d) =>
  limit(async () => {
    const base = { name: d.name, symbol: null, sources: ["dex-program"] as AssetSource[], cg: null, token: null, crossCheck: [] };
    try {
      const { ratedAt: _r, ...rest } = await withTimeout(rateProgram(deps, d.programId));
      // DEX programs have no market cap; liquidity is reported separately, QAMC not applied.
      assets.push({ ...rest, ...base, marketCap: { usd: null, basis: null, evidenceId: null }, qamcUsd: null, valueAtRiskUsd: null });
    } catch (e) {
      assets.push({
        ...base,
        asset: d.programId,
        assetType: "program",
        grade: "NR",
        ktc: null,
        worstPower: null,
        powers: [],
        marketCap: { usd: null, basis: null, evidenceId: null },
        qamcUsd: null,
        valueAtRiskUsd: null,
        error: e instanceof Error ? e.message.slice(0, 200) : String(e),
      });
    }
    if (++done % 25 === 0 || done === total) log(`rated ${done}/${total}`);
  }),
);

await Promise.all([...tokenJobs, ...programJobs]);

// 5) FX + write
let fxv: Snapshot["fx"] = null;
try {
  fxv = await cg.fx(client);
} catch (e) {
  log(`fx failed: ${e instanceof Error ? e.message : e}`);
}

assets.sort((a, b) => (b.valueAtRiskUsd ?? -1) - (a.valueAtRiskUsd ?? -1));
const snapshot: Snapshot = {
  version: 1,
  generatedAt: now.toISOString(),
  network: "solana-mainnet",
  deadline: PQ_DEADLINE_ISO,
  registry: deps.registry.name,
  fx: fxv,
  totals: computeTotals(assets),
  assets,
  dexes: [...dexes.values()].sort((a, b) => b.sampledLiquidityUsd - a.sampledLiquidityUsd),
  notes: [
    "Ratings read Solana mainnet (read-only). The backup registry is a devnet prototype — not the official Solana program.",
    "QAMC is a stress test, not a price.",
    "Exposed value = Solana supply × price where CoinGecko's market cap spans several chains.",
    `DEX liquidity is the sum of reserves over CoinGecko pools sampled by 24h volume (min reserve $${arg("min-reserve", 25_000)}).`,
  ],
};

const dir = join(root, "data", "snapshots");
mkdirSync(dir, { recursive: true });
const day = now.toISOString().slice(0, 10);
const json = JSON.stringify(snapshot, snapshotReplacer);
writeFileSync(join(dir, `${day}.json`), json);
writeFileSync(join(dir, "latest.json"), json);
const evJson = JSON.stringify(Object.fromEntries(evidence.all().map((e) => [e.id, e])));
writeFileSync(join(dir, `evidence-${day}.json`), evJson);
writeFileSync(join(dir, "evidence-latest.json"), evJson);

const t = snapshot.totals;
log(
  `snapshot ${day}: ${t.assets} assets (${t.rated} rated, ${t.nr} NR); exposed $${(t.exposedValueUsd / 1e9).toFixed(2)}B; ` +
    `value at quantum risk $${(t.valueAtRiskUsd / 1e9).toFixed(2)}B; evidence ${evidence.size}`,
);
log(`grades: ${Object.entries(t.byGrade).map(([g, n]) => `${g}=${n}`).join(" ")}`);
