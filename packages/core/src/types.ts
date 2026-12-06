export type EvidenceId = string;

export type EvidenceSource = "coingecko" | "solana-rpc" | "derived";

export interface Evidence {
  id: EvidenceId;
  source: EvidenceSource;
  /** CoinGecko path (no host, no key) */
  path?: string;
  /** Solana RPC method */
  method?: string;
  params: unknown;
  fetchedAt: string;
  slot?: number;
  sha256: string;
  note?: string;
}

/**
 * How an authority is held.
 * - none: authority not set (revoked)
 * - final: immutable program / no upgrade authority
 * - wallet: an ed25519 key (on curve) — 1 key
 * - spl_multisig: SPL Token native m-of-n multisig account
 * - squads: Squads v3/v4 vault
 * - pda: program-derived address; control passes to the program's upgrade authority
 * - unknown: could not be resolved. Never guessed.
 */
export type AuthorityKind = "none" | "final" | "wallet" | "spl_multisig" | "squads" | "pda" | "unknown";

export interface AuthorityNode {
  address: string | null;
  kind: AuthorityKind;
  /** Keys to compromise. Infinity for none/final, null for unknown. */
  ktc: number | null;
  /** true when a multisig had unresolved members and ktc is a lower bound */
  ktcLowerBound?: boolean;
  evidence: EvidenceId[];
  // multisig (spl_multisig | squads)
  multisig?: string;
  squadsVersion?: 3 | 4;
  threshold?: number;
  members?: AuthorityNode[];
  timeLockSeconds?: number;
  // pda
  program?: string;
  /** upgrade authority of `program` */
  programAuthority?: AuthorityNode;
  inferred?: boolean;
  /** how the signing program was inferred: "account-owner" | tx signature */
  inferredFrom?: string;
  note?: string;
}

export type PowerType = "permanent_delegate" | "upgrade" | "mint" | "freeze";

export const POWER_WEIGHTS: Record<PowerType, number> = {
  permanent_delegate: 1.0,
  upgrade: 1.0,
  mint: 0.6,
  freeze: 0.4,
};

export interface Power {
  type: PowerType;
  weight: number;
  authority: AuthorityNode;
  /** for upgrade powers: the program whose upgrade authority this is */
  program?: string;
  /** why this power exists, e.g. "mint authority", "program behind PDA mint authority" */
  reason: string;
  /** authority changed in the last 30 days; null = not checked / unknown */
  changedRecently: boolean | null;
  changeEvidence?: EvidenceId[];
  protected: boolean;
}

export type Grade = "AAA" | "AA" | "A" | "BBB" | "BB" | "B" | "C" | "D" | "NR";

export const GRADE_ORDER: Grade[] = ["AAA", "AA", "A", "BBB", "BB", "B", "C", "D"];

export interface MintInfo {
  mint: string;
  program: string;
  is2022: boolean;
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  permanentDelegate: string | null;
  transferHookProgram: string | null;
  /** other Token-2022 authorities, informational */
  otherAuthorities: Record<string, string | null>;
  slot: number;
  evidenceId: EvidenceId;
}

export interface MarketCap {
  usd: number | null;
  basis: "market_cap" | "fdv" | "solana_supply" | null;
  evidenceId: EvidenceId | null;
  /** why usd is null when CoinGecko did return a figure */
  note?: string;
}

export interface AssetRating {
  asset: string;
  assetType: "token" | "program";
  grade: Grade;
  ktc: number | null;
  worstPower: PowerType | null;
  powers: Power[];
  marketCap: MarketCap;
  /** stress test, not a price */
  qamcUsd: number | null;
  valueAtRiskUsd: number | null;
  ratedAt: string;
}
