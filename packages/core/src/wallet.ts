import type { CgClient } from "./cg/client";
import { tokenPrice, tokensMulti } from "./cg/endpoints";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "./constants";
import type { SnapshotAsset } from "./snapshot";
import type { SolanaReader } from "./solana/rpc";
import { GRADE_ORDER, type EvidenceId, type Grade, type Power } from "./types";

export const NATIVE_SOL = "So11111111111111111111111111111111111111112";

export interface WalletHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  grade: Grade;
  /** share of value that depends on unprotected keys under the QAMC stress test */
  atRiskShare: number | null;
  valueAtRiskUsd: number | null;
  ratedFrom: "snapshot" | "live" | "native" | "unrated";
  evidence: EvidenceId[];
}

export interface WalletReport {
  address: string;
  holdings: WalletHolding[];
  totalValueUsd: number;
  valueAtRiskUsd: number;
  unratedValueUsd: number;
  droppedDust: number;
  /** mints not priced because the wallet holds more than maxMints */
  skippedMints: number;
  evidence: EvidenceId[];
}

/** 1 − Π(1 − w·u): the at-risk share used by QAMC; null if any power is unresolved. */
export function atRiskShare(powers: Pick<Power, "weight" | "protected" | "authority">[]): number | null {
  if (powers.some((p) => p.authority.ktc === null)) return null;
  return 1 - powers.reduce((f, p) => f * (1 - p.weight * (p.protected ? 0 : 1)), 1);
}

export interface WalletDeps {
  reader: SolanaReader;
  cg: CgClient;
  lookup: (mint: string) => SnapshotAsset | undefined;
  /** live rating for mints not in the snapshot (bounded by maxLive) */
  rateLive?: (mint: string) => Promise<{ grade: Grade; powers: Power[] } | null>;
  maxLive?: number;
  /** at most this many distinct mints are priced (default 300) */
  maxMints?: number;
  dustUsd?: number;
}

export async function checkWallet(deps: WalletDeps, address: string): Promise<WalletReport> {
  const [bal, legacy, t22] = await Promise.all([
    deps.reader.getBalance(address),
    deps.reader.getTokenAccountsByOwner(address, TOKEN_PROGRAM_ID),
    deps.reader.getTokenAccountsByOwner(address, TOKEN_2022_PROGRAM_ID),
  ]);
  const evidence = [bal.evidenceId, legacy.evidenceId, t22.evidenceId];

  const amounts = new Map<string, number>();
  if (bal.lamports > 0) amounts.set(NATIVE_SOL, bal.lamports / 1e9);
  for (const a of [...legacy.accounts, ...t22.accounts]) {
    if (!(a.uiAmount > 0)) continue;
    amounts.set(a.mint, (amounts.get(a.mint) ?? 0) + a.uiAmount);
  }
  // Pools and program vaults can hold thousands of mints. Price the rated ones first, then the rest up to a cap.
  const maxMints = deps.maxMints ?? 300;
  const ordered = [...amounts.keys()].sort((a, b) => Number(!deps.lookup(a) && a !== NATIVE_SOL) - Number(!deps.lookup(b) && b !== NATIVE_SOL));
  const skippedMints = Math.max(0, ordered.length - maxMints);
  for (const m of ordered.slice(maxMints)) amounts.delete(m);
  const prices = amounts.size ? await tokenPrice(deps.cg, [...amounts.keys()]) : new Map();

  const dust = deps.dustUsd ?? 1;
  let dropped = 0;
  const priced: { mint: string; amount: number; priceUsd: number; valueUsd: number; ev: EvidenceId[] }[] = [];
  for (const [mint, amount] of amounts) {
    const p = prices.get(mint);
    const priceUsd = p?.usd ?? null;
    if (priceUsd === null || amount * priceUsd < dust) {
      dropped++;
      continue;
    }
    priced.push({ mint, amount, priceUsd, valueUsd: amount * priceUsd, ev: [p!.evidenceId] });
  }
  priced.sort((a, b) => b.valueUsd - a.valueUsd);

  // names + logos for holdings outside the snapshot (one batched CoinGecko call)
  const unknown = priced.filter((h) => h.mint !== NATIVE_SOL && !deps.lookup(h.mint)).map((h) => h.mint);
  const meta = unknown.length ? (await tokensMulti(deps.cg, unknown).catch(() => null))?.tokens : undefined;

  // live-rate the most valuable unknown holdings in parallel (bounded)
  const liveTargets = unknown.slice(0, deps.rateLive ? (deps.maxLive ?? 8) : 0);
  const liveResults = new Map(
    await Promise.all(liveTargets.map(async (m) => [m, await deps.rateLive!(m).catch(() => null)] as const)),
  );

  const holdings: WalletHolding[] = [];
  for (const { mint, amount, priceUsd, valueUsd, ev } of priced) {
    const snap = deps.lookup(mint);
    const m = meta?.get(mint);
    if (m) ev.push(m.evidenceId);
    let grade: Grade = "NR";
    let share: number | null = null;
    let ratedFrom: WalletHolding["ratedFrom"] = "unrated";
    if (mint === NATIVE_SOL) {
      grade = "AAA";
      share = 0;
      ratedFrom = "native";
    } else if (snap) {
      grade = snap.grade;
      share = snap.grade === "NR" ? null : atRiskShare(snap.powers);
      ratedFrom = "snapshot";
    } else {
      const r = liveResults.get(mint);
      if (r) {
        grade = r.grade;
        share = r.grade === "NR" ? null : atRiskShare(r.powers);
        ratedFrom = "live";
      }
    }
    holdings.push({
      mint,
      symbol: snap?.symbol ?? m?.data.attributes.symbol ?? (mint === NATIVE_SOL ? "SOL" : null),
      name: snap?.name ?? m?.data.attributes.name ?? (mint === NATIVE_SOL ? "Solana (native)" : null),
      imageUrl: snap?.cg?.imageUrl ?? m?.data.attributes.image_url ?? null,
      amount,
      priceUsd,
      valueUsd,
      grade,
      atRiskShare: share,
      valueAtRiskUsd: share === null ? null : valueUsd * share,
      ratedFrom,
      evidence: ev,
    });
  }

  const rank = (g: Grade) => (g === "NR" ? -1 : GRADE_ORDER.indexOf(g));
  holdings.sort((a, b) => rank(b.grade) - rank(a.grade) || (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return {
    address,
    holdings,
    totalValueUsd: holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0),
    valueAtRiskUsd: holdings.reduce((s, h) => s + (h.valueAtRiskUsd ?? 0), 0),
    unratedValueUsd: holdings.filter((h) => h.atRiskShare === null).reduce((s, h) => s + (h.valueUsd ?? 0), 0),
    droppedDust: dropped,
    skippedMints,
    evidence,
  };
}
