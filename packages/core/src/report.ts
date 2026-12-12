// Quantum Exposure Report ("Q-Core"): one JSON answer to "how exposed is this token to a broken Ed25519 key?"
// Built on top of a rating (grade + powers from Solana RPC) and three CoinGecko onchain endpoints.
// Every factor carries its raw value and the evidence ids of the responses it came from. Nothing is invented:
// a missing response leaves the factor at level "nr".
import { PublicKey } from "@solana/web3.js";
import type { CgClient } from "./cg/client";
import { toNum, tokenInfo, tokenPools, topHolders, stripNetwork } from "./cg/endpoints";
import { effectiveTimeLock } from "./solana/classify";
import type { AssetRating, AuthorityKind, AuthorityNode, Evidence, EvidenceId, Grade, Power, PowerType } from "./types";

export type Level = "good" | "watch" | "bad" | "nr";

export interface ReportFactor {
  id: "authority" | "value_at_risk" | "holder_keys" | "concentration" | "migration" | "pq_backup" | "liquidity";
  label: string;
  level: Level;
  /** the raw number or label the level was derived from */
  value: number | string | null;
  unit?: "usd" | "percent" | "keys" | "label";
  explanation: string;
  evidence: EvidenceId[];
}

export type HolderKeyType = "keypair" | "program" | "unknown";

export interface ReportHolder {
  rank: number;
  address: string;
  label: string | null;
  percentage: number | null;
  valueUsd: number | null;
  /**
   * keypair: the address is a point on the Ed25519 curve, so a private key exists and the balance is
   * guarded by that one key. program: off-curve (a PDA: vault, pool, multisig), no private key exists.
   */
  keyType: HolderKeyType;
}

export interface ReportPool {
  address: string;
  name: string;
  dex: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
}

export type Rotation = "nothing_to_steal" | "smart_account" | "multisig" | "program" | "bare_key" | "unknown";

export interface ReportAuthority {
  power: PowerType;
  reason: string;
  holder: AuthorityKind;
  address: string | null;
  keysToCompromise: number | null;
  threshold?: number;
  members?: number;
  timeLockSeconds?: number;
  rotation: Rotation;
  pqBackup: boolean;
  evidence: EvidenceId[];
}

export interface ExposureReport {
  version: 1;
  asset: string;
  assetType: "token" | "program";
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  coingeckoId: string | null;
  generatedAt: string;
  ratedAt: string | null;
  grade: Grade;
  keysToCompromise: number | null;
  worstPower: PowerType | null;
  market: {
    exposedValueUsd: number | null;
    basis: string | null;
    valueAtRiskUsd: number | null;
    qamcUsd: number | null;
    liquidityUsd: number | null;
    volume24hUsd: number | null;
  };
  security: {
    cgMintAuthority: string | null;
    cgFreezeAuthority: string | null;
    gtScore: number | null;
    honeypot: string | null;
    holderCount: number | null;
    top10Percent: number | null;
    developerHoldingPercent: number | null;
    categories: string[];
    /** CoinGecko flags that disagree with what Solana RPC shows */
    crossCheck: string[];
  };
  authorities: ReportAuthority[];
  holders: {
    top: ReportHolder[];
    keypairPercent: number | null;
    programPercent: number | null;
    keypairValueUsd: number | null;
  };
  pools: ReportPool[];
  factors: ReportFactor[];
  summary: string;
  /** source records for every evidence id referenced above that the caller could resolve */
  sources: Record<EvidenceId, Pick<Evidence, "source" | "path" | "method" | "fetchedAt" | "slot">>;
  disclaimer: string;
}

export const REPORT_DISCLAIMER =
  "A transparent heuristic of exposure and readiness, not a security audit. It does not detect attacks and does not say any key is broken. Ratings describe onchain control, not investment merit.";

/** On-curve = an Ed25519 public key with a private key behind it. Off-curve = PDA. */
export function holderKeyType(address: string): HolderKeyType {
  try {
    return PublicKey.isOnCurve(new PublicKey(address).toBytes()) ? "keypair" : "program";
  } catch {
    return "unknown";
  }
}

export function rotationOf(n: AuthorityNode): Rotation {
  switch (n.kind) {
    case "none":
    case "final":
      return "nothing_to_steal";
    case "squads":
      return "smart_account";
    case "spl_multisig":
      return "multisig";
    case "pda":
      return "program";
    case "wallet":
      return "bare_key";
    default:
      return "unknown";
  }
}

const ROTATION_TEXT: Record<Rotation, string> = {
  nothing_to_steal: "revoked or immutable: there is no key to steal",
  smart_account: "a Squads smart account: signers can be swapped without moving the asset (Squads is adding post-quantum signers)",
  multisig: "an SPL multisig: several keys must sign, but its member keys are fixed and can only be replaced by moving the authority",
  program: "a program-derived address: no private key, control passes to whoever can upgrade that program",
  bare_key: "a single bare keypair: one Ed25519 key, and replacing it means a set-authority transaction from that same key",
  unknown: "could not be resolved",
};

export function summarizeAuthorities(powers: Power[]): ReportAuthority[] {
  return powers.map((p) => ({
    power: p.type,
    reason: p.reason,
    holder: p.authority.kind,
    address: p.authority.address,
    keysToCompromise: p.authority.ktc === Infinity ? null : p.authority.ktc,
    threshold: p.authority.threshold,
    members: p.authority.members?.length,
    timeLockSeconds: effectiveTimeLock(p.authority) || undefined,
    rotation: rotationOf(p.authority),
    pqBackup: p.protected,
    evidence: p.authority.evidence,
  }));
}

const usd = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`;
const pct = (n: number) => `${n.toFixed(1)}%`;
const POWER_NAME: Record<PowerType, string> = {
  mint: "mint new supply",
  freeze: "freeze holders' balances",
  upgrade: "rewrite the program",
  permanent_delegate: "move anyone's balance (permanent delegate)",
};

/** see exposureReport: pools reporting more reserve than this multiple of daily volume are treated as mispriced */
export const MAX_RESERVE_TO_VOLUME = 500;
/** pool sides whose USD price is reliable enough to trust a pool's reserve: wSOL, USDC, USDT */
export const PRICE_ANCHORS = [
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
];

export function gradeLevel(g: Grade): Level {
  if (g === "NR") return "nr";
  if (g === "AAA" || g === "AA" || g === "A") return "good";
  if (g === "BBB" || g === "BB") return "watch";
  return "bad";
}

export interface RatingInput
  extends Pick<AssetRating, "asset" | "assetType" | "grade" | "ktc" | "worstPower" | "powers" | "marketCap" | "qamcUsd" | "valueAtRiskUsd"> {
  ratedAt?: string | null;
  symbol?: string | null;
  name?: string | null;
  imageUrl?: string | null;
  coingeckoId?: string | null;
}

export interface ReportDeps {
  cg: CgClient;
  now: Date;
  /** resolve an evidence id (CoinGecko or RPC) to its record; ids it can't resolve are still listed in factors */
  evidence?: (id: EvidenceId) => Evidence | undefined;
}

/** Collect CoinGecko security, holder and pool data for a rated token and explain it factor by factor. */
export async function exposureReport(deps: ReportDeps, r: RatingInput): Promise<ExposureReport> {
  const isToken = r.assetType === "token";
  const [info, holders, pools] = isToken
    ? await Promise.all([
        tokenInfo(deps.cg, r.asset).catch(() => null),
        topHolders(deps.cg, r.asset, 40).catch(() => null),
        tokenPools(deps.cg, r.asset, 1).catch(() => null),
      ])
    : [null, null, null];

  const a = info?.data.data.attributes;
  const dist = a?.holders?.distribution_percentage ?? null;
  const top10 = dist ? toNum(dist["top_10"] ?? null) : null;

  // ---- holders: who sits on the supply, and is each one a single Ed25519 key?
  const top: ReportHolder[] = (holders?.data.data.attributes.holders ?? []).map((h) => ({
    rank: h.rank,
    address: h.address,
    label: h.label ?? null,
    percentage: toNum(h.percentage),
    valueUsd: toNum(h.value),
    keyType: holderKeyType(h.address),
  }));
  const sumPct = (t: HolderKeyType) => (top.length ? top.filter((h) => h.keyType === t).reduce((s, h) => s + (h.percentage ?? 0), 0) : null);
  const keypairPercent = sumPct("keypair");
  const programPercent = sumPct("program");
  const keypairValueUsd = top.length ? top.filter((h) => h.keyType === "keypair").reduce((s, h) => s + (h.valueUsd ?? 0), 0) : null;

  // ---- pools: exit liquidity
  const dexOf = (p: { relationships?: { dex?: { data?: { id: string } | null } } }) => p.relationships?.dex?.data?.id ?? null;
  // A pool's USD reserve is priced from both of its tokens, so a pool pairing this token with a mispriced one can
  // report billions (CoinGecko lists "GRAM / USDC" at $9.9B with $94K daily volume). We only count pools whose
  // other side is this token itself or a pricing anchor (SOL, USDC, USDT), and drop any whose reserve is over
  // MAX_RESERVE_TO_VOLUME × its 24h volume.
  const anchors = new Set([...PRICE_ANCHORS, r.asset]);
  const sideOk = (rel: { data?: { id: string } | null } | undefined) => {
    const m = stripNetwork(rel?.data?.id);
    return !!m && anchors.has(m);
  };
  const allPools = (pools?.data.data ?? []).map((p) => ({
    row: {
      address: p.attributes.address,
      name: p.attributes.name,
      dex: dexOf(p as never),
      reserveUsd: toNum(p.attributes.reserve_in_usd),
      volume24hUsd: toNum(p.attributes.volume_usd?.h24),
      createdAt: p.attributes.pool_created_at ?? null,
    } satisfies ReportPool,
    anchored: sideOk(p.relationships?.base_token) && sideOk(p.relationships?.quote_token),
  }));
  const plausible = ({ row, anchored }: (typeof allPools)[number]) =>
    anchored && row.reserveUsd !== null && row.reserveUsd <= MAX_RESERVE_TO_VOLUME * Math.max(row.volume24hUsd ?? 0, 1_000);
  const poolRows = allPools
    .filter(plausible)
    .map((p) => p.row)
    .sort((x, y) => (y.volume24hUsd ?? 0) - (x.volume24hUsd ?? 0));
  const excludedPools = allPools.length - poolRows.length;
  const liquidityUsd = pools ? poolRows.reduce((s, p) => s + (p.reserveUsd ?? 0), 0) : null;
  const volume24hUsd = pools ? poolRows.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0) : null;

  // ---- authorities
  const authorities = summarizeAuthorities(r.powers);
  const authEv = r.powers.flatMap((p) => p.authority.evidence);
  const live = authorities.filter((x) => x.rotation !== "nothing_to_steal");

  // ---- cross-check CoinGecko's yes/no flags against RPC
  const crossCheck: string[] = [];
  const rpcHas = (t: PowerType) => r.powers.some((p) => p.type === t && p.authority.kind !== "none");
  if (a?.mint_authority === "no" && rpcHas("mint")) crossCheck.push("CoinGecko lists no mint authority, but Solana RPC shows one is set.");
  if (a?.mint_authority === "yes" && isToken && !rpcHas("mint")) crossCheck.push("CoinGecko lists a mint authority, but Solana RPC shows it revoked.");
  if (a?.freeze_authority === "no" && rpcHas("freeze")) crossCheck.push("CoinGecko lists no freeze authority, but Solana RPC shows one is set.");
  if (a?.freeze_authority === "yes" && isToken && !rpcHas("freeze")) crossCheck.push("CoinGecko lists a freeze authority, but Solana RPC shows it revoked.");

  const factors: ReportFactor[] = [];

  // 1. authority (the grade itself)
  const worst = r.worstPower;
  factors.push({
    id: "authority",
    label: "Who can take over the token",
    level: gradeLevel(r.grade),
    value: r.ktc === Infinity ? "no live authority" : r.ktc,
    unit: r.ktc === Infinity ? "label" : "keys",
    explanation:
      r.grade === "NR"
        ? "Part of the chain of control could not be resolved onchain, so no grade is given (never guessed)."
        : !live.length
          ? "Every authority is revoked or the program is immutable: no key, quantum-broken or not, can change this token."
          : `The weakest path needs ${r.ktc} key${r.ktc === 1 ? "" : "s"} to ${worst ? POWER_NAME[worst] : "act"}. Grade ${r.grade}.`,
    evidence: authEv,
  });

  // 2. value at risk (QAMC stress test)
  const exposed = r.marketCap.usd;
  const var_ = r.valueAtRiskUsd;
  const share = exposed && var_ !== null ? (var_ / exposed) * 100 : null;
  factors.push({
    id: "value_at_risk",
    label: "Value behind keys with no post-quantum backup",
    level: share === null ? "nr" : share === 0 ? "good" : share < 40 ? "watch" : "bad",
    value: var_,
    unit: "usd",
    explanation:
      share === null
        ? "No exposed value could be computed (no market cap, or an unresolved authority)."
        : share === 0
          ? "No value depends on an unprotected key."
          : `Stress test, not a price: if every authority key without a post-quantum backup were broken, ${usd(var_!)} (${pct(share)}) of ${usd(exposed!)} would be at stake.`,
    evidence: [r.marketCap.evidenceId, ...authEv].filter((x): x is string => !!x),
  });

  // 3. holder keys
  factors.push({
    id: "holder_keys",
    label: "Supply held by single keypairs",
    level: keypairPercent === null ? "nr" : keypairPercent >= 50 ? "bad" : keypairPercent >= 20 ? "watch" : "good",
    value: keypairPercent,
    unit: "percent",
    explanation:
      keypairPercent === null
        ? "CoinGecko returned no top-holder list for this token."
        : `Among the top ${top.length} holders, ${pct(keypairPercent)} of total supply sits at plain keypair addresses (one Ed25519 key each, its public key visible onchain) and ${pct(programPercent ?? 0)} in program-owned accounts (vaults, pools, multisigs) that have no private key.${keypairValueUsd ? ` Keypair-held value: ${usd(keypairValueUsd)}.` : ""}`,
    evidence: holders ? [holders.evidenceId] : [],
  });

  // 4. concentration
  factors.push({
    id: "concentration",
    label: "Holder concentration",
    level: top10 === null ? "nr" : top10 >= 70 ? "bad" : top10 >= 40 ? "watch" : "good",
    value: top10,
    unit: "percent",
    explanation:
      top10 === null
        ? "CoinGecko returned no holder distribution."
        : `The top 10 holders own ${pct(top10)} of supply${a?.holders?.count ? ` across ${a.holders.count.toLocaleString("en-US")} holders` : ""}. The fewer keys hold the supply, the fewer an attacker has to break.`,
    evidence: info ? [info.evidenceId] : [],
  });

  // 5. migration readiness
  const bare = live.filter((x) => x.rotation === "bare_key");
  const smart = live.filter((x) => x.rotation === "smart_account");
  const unknown = authorities.filter((x) => x.rotation === "unknown");
  factors.push({
    id: "migration",
    label: "Can the authority keys be rotated later?",
    level: unknown.length ? "nr" : !live.length ? "good" : bare.length ? "bad" : smart.length === live.length ? "good" : "watch",
    value: !live.length ? "nothing to migrate" : bare.length ? `${bare.length} bare key${bare.length > 1 ? "s" : ""}` : `${live.length} managed`,
    unit: "label",
    explanation: !live.length
      ? "There is no live authority, so nothing has to migrate."
      : live.map((x) => `${x.power}: ${ROTATION_TEXT[x.rotation]}.`).join(" "),
    evidence: authEv,
  });

  // 6. PQ backup (devnet prototype registry)
  const backed = live.filter((x) => x.pqBackup).length;
  factors.push({
    id: "pq_backup",
    label: "Post-quantum backup registered",
    level: !live.length ? "good" : backed === live.length ? "good" : backed ? "watch" : "bad",
    value: live.length ? `${backed}/${live.length}` : "n/a",
    unit: "label",
    explanation: !live.length
      ? "No live authority needs a backup key."
      : `${backed} of ${live.length} live authorities have enough signers with a registered post-quantum backup. Solana's official PQ Key Registry targets Q1 2027 (mainnet target 31 March 2027); until then this checks Q-Grade's devnet prototype registry.`,
    evidence: [],
  });

  // 7. liquidity (context)
  factors.push({
    id: "liquidity",
    label: "Onchain liquidity",
    level: "nr",
    value: liquidityUsd,
    unit: "usd",
    explanation:
      liquidityUsd === null
        ? "CoinGecko returned no pools for this token."
        : `${usd(liquidityUsd)} in ${poolRows.length} pools from CoinGecko's first page, ${usd(volume24hUsd ?? 0)} traded in 24h. Context: how much an attacker holding a broken mint key could sell into.${
            excludedPools
              ? ` ${excludedPools} other pools left out: they pair with a token we can't price reliably, or report a reserve over ${MAX_RESERVE_TO_VOLUME}× their daily volume.`
              : ""
          }`,
    evidence: pools ? [pools.evidenceId] : [],
  });

  const name = r.symbol ?? a?.symbol ?? r.name ?? a?.name ?? `${r.asset.slice(0, 4)}…${r.asset.slice(-4)}`;
  const summary = summarize(name, r, live, keypairPercent, top10, share);

  const sources: ExposureReport["sources"] = {};
  if (deps.evidence) {
    const ids = new Set(factors.flatMap((f) => f.evidence));
    for (const id of ids) {
      const e = deps.evidence(id);
      if (e) sources[id] = { source: e.source, path: e.path, method: e.method, fetchedAt: e.fetchedAt, slot: e.slot };
    }
  }

  return {
    version: 1,
    asset: r.asset,
    assetType: r.assetType,
    symbol: r.symbol ?? a?.symbol ?? null,
    name: r.name ?? a?.name ?? null,
    imageUrl: r.imageUrl ?? a?.image_url ?? null,
    coingeckoId: r.coingeckoId ?? a?.coingecko_coin_id ?? null,
    generatedAt: deps.now.toISOString(),
    ratedAt: r.ratedAt ?? null,
    grade: r.grade,
    keysToCompromise: r.ktc === Infinity ? null : r.ktc,
    worstPower: r.worstPower,
    market: { exposedValueUsd: exposed, basis: r.marketCap.basis, valueAtRiskUsd: var_, qamcUsd: r.qamcUsd, liquidityUsd, volume24hUsd },
    security: {
      cgMintAuthority: a?.mint_authority ?? null,
      cgFreezeAuthority: a?.freeze_authority ?? null,
      gtScore: a?.gt_score ?? null,
      honeypot: a?.is_honeypot === undefined || a?.is_honeypot === null ? null : String(a.is_honeypot),
      holderCount: a?.holders?.count ?? null,
      top10Percent: top10,
      developerHoldingPercent: toNum(a?.developer_holding_percentage),
      categories: a?.categories ?? [],
      crossCheck,
    },
    authorities,
    holders: { top, keypairPercent, programPercent, keypairValueUsd },
    pools: poolRows.slice(0, 8),
    factors,
    summary,
    sources,
    disclaimer: REPORT_DISCLAIMER,
  };
}

function summarize(
  name: string,
  r: RatingInput,
  live: ReportAuthority[],
  keypairPct: number | null,
  top10: number | null,
  share: number | null,
): string {
  const parts: string[] = [];
  if (r.grade === "NR") parts.push(`${name} is not rated: part of its chain of control could not be resolved onchain.`);
  else if (!live.length) parts.push(`${name} grades ${r.grade}: every authority is revoked or immutable, so no single key can change it.`);
  else {
    const worst = r.worstPower ? POWER_NAME[r.worstPower] : "control it";
    const bare = live.find((x) => x.rotation === "bare_key");
    parts.push(
      `${name} grades ${r.grade}: ${r.ktc === 1 ? "one key" : `${r.ktc} keys`} could ${worst}${bare ? ", and at least one authority is a bare keypair that cannot be rotated without moving it" : ""}.`,
    );
  }
  if (share !== null && share > 0) parts.push(`${pct(share)} of its exposed value depends on keys with no post-quantum backup.`);
  if (keypairPct !== null) parts.push(`${pct(keypairPct)} of its supply sits at single-keypair addresses among its top holders.`);
  if (top10 !== null) parts.push(`Top 10 holders own ${pct(top10)}.`);
  return parts.join(" ");
}

/** Normalise a CoinGecko pool id like "solana_<addr>" */
export const poolAddress = stripNetwork;
