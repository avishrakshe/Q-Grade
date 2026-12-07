import * as squads from "@sqds/multisig";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { SQUADS_V3_PROGRAM_ID, SQUADS_V4_PROGRAM_ID } from "../constants";
import type { EvidenceId } from "../types";
import { base64Data, type ParsedIx, type SignatureInfo, type SolanaReader } from "./rpc";

export interface SquadsMultisig {
  version: 3 | 4;
  multisig: string;
  vaultIndex: number;
  threshold: number;
  /** members able to approve (v4: Vote permission; v3: every key) */
  voters: string[];
  allMembers: string[];
  timeLockSeconds: number;
  evidence: EvidenceId[];
}

const V4 = new PublicKey(SQUADS_V4_PROGRAM_ID);
const V3 = new PublicKey(SQUADS_V3_PROGRAM_ID);
const VAULT_INDEXES = [0, 1, 2, 3];
const PERM_VOTE = 1 << 1;

export function v4VaultPda(multisig: string, index: number): string {
  return squads.getVaultPda({ multisigPda: new PublicKey(multisig), index, programId: V4 })[0].toBase58();
}

/** Squads v3 (squads-mpl) authority PDA: ["squad", multisig, u32 LE index, "authority"] */
export function v3VaultPda(multisig: string, index: number): string {
  const idx = new Uint8Array(4);
  new DataView(idx.buffer).setUint32(0, index, true);
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode("squad"), new PublicKey(multisig).toBytes(), idx, new TextEncoder().encode("authority")],
    V3,
  )[0].toBase58();
}

/**
 * Squads v3 `Ms` account: 8 disc | u16 threshold | u16 authority_index | u32 transaction_index |
 * u32 ms_change_index | u8 bump | Pubkey create_key | bool allow_external_execute | Vec<Pubkey> keys
 */
export function decodeV3Multisig(b: Uint8Array): { threshold: number; keys: string[] } | null {
  if (b.length < 58) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const threshold = dv.getUint16(8, true);
  const n = dv.getUint32(54, true);
  if (n > 64 || b.length < 58 + 32 * n) return null;
  const keys: string[] = [];
  for (let i = 0; i < n; i++) keys.push(bs58.encode(b.slice(58 + 32 * i, 90 + 32 * i)));
  return { threshold, keys };
}

/** Accounts passed to Squads instructions in a transaction (top-level and inner). */
function squadsCandidates(ixs: ParsedIx[]): { v4: string[]; v3: string[] } {
  const v4 = new Set<string>();
  const v3 = new Set<string>();
  for (const ix of ixs) {
    if (ix.programId === SQUADS_V4_PROGRAM_ID) ix.accounts?.forEach((a) => v4.add(a));
    if (ix.programId === SQUADS_V3_PROGRAM_ID) ix.accounts?.forEach((a) => v3.add(a));
  }
  return { v4: [...v4], v3: [...v3] };
}

/**
 * A vault doesn't store its multisig. Find it by looking at transactions that touch the vault,
 * collecting accounts passed to Squads instructions, and re-deriving the vault PDA for indexes 0–3
 * until one matches. Only a confirmed derivation counts.
 *
 * 1) the most recent transactions (cheap, finds active vaults);
 * 2) if that fails, a deterministic, evenly spaced sample across the address's full signature
 *    history (busy vaults whose recent activity is only incoming transfers, e.g. xStocks' delegate).
 * The deep search runs once per address per reader.
 */
export async function detectSquadsVault(
  reader: SolanaReader,
  authority: string,
  opts: { signatureLimit?: number; maxTx?: number; deepSignatures?: number; deepTx?: number } = {},
): Promise<SquadsMultisig | null> {
  const { sigs, evidenceId: sigEv } = await reader.getSignatures(authority, opts.signatureLimit ?? 50);
  const tried = new Set<string>();
  const seen = new Set<string>();
  const recent = sigs.filter((s) => !s.err).slice(0, opts.maxTx ?? 20);
  for (const s of recent) {
    seen.add(s.signature);
    const hit = await checkTx(reader, authority, s.signature, sigEv, tried);
    if (hit) return hit;
  }
  if (sigs.length < (opts.signatureLimit ?? 50)) return null; // short history: nothing older to look at

  let byReader = deepCache.get(reader);
  if (!byReader) deepCache.set(reader, (byReader = new Map()));
  let p = byReader.get(authority);
  if (!p) {
    // best effort: a failed deep search falls through to PDA-program inference, never fails the chain
    p = deepSearch(reader, authority, opts.deepSignatures ?? 5000, opts.deepTx ?? 120, seen, tried).catch(() => null);
    byReader.set(authority, p);
  }
  return p;
}

const deepCache = new WeakMap<SolanaReader, Map<string, Promise<SquadsMultisig | null>>>();

async function deepSearch(
  reader: SolanaReader,
  authority: string,
  maxSignatures: number,
  maxTx: number,
  seen: Set<string>,
  tried: Set<string>,
): Promise<SquadsMultisig | null> {
  const all: SignatureInfo[] = [];
  const pageEvidence: EvidenceId[] = [];
  let before: string | undefined;
  while (all.length < maxSignatures) {
    const { sigs, evidenceId } = await reader.getSignatures(authority, 1000, before);
    pageEvidence.push(evidenceId);
    all.push(...sigs);
    if (sigs.length < 1000) break;
    before = sigs.at(-1)?.signature;
    if (!before) break;
  }
  const ok = all.filter((s) => !s.err && !seen.has(s.signature));
  if (!ok.length) return null;
  // oldest first is often where a vault was set up; then evenly spaced through the rest
  const step = Math.max(1, Math.floor(ok.length / maxTx));
  const picks = [...ok.slice(-10).reverse(), ...ok.filter((_, i) => i % step === 0)].slice(0, maxTx);
  for (const s of picks) {
    const hit = await checkTx(reader, authority, s.signature, pageEvidence[0] as EvidenceId, tried);
    if (hit) return { ...hit, evidence: [...pageEvidence, ...hit.evidence.slice(1)] };
  }
  return null;
}

async function checkTx(
  reader: SolanaReader,
  authority: string,
  signature: string,
  sigEv: EvidenceId,
  tried: Set<string>,
): Promise<SquadsMultisig | null> {
  const { tx, evidenceId: txEv } = await reader.getTransaction(signature);
  if (!tx) return null;
  const ixs = [...tx.transaction.message.instructions, ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions)];
  const { v4, v3 } = squadsCandidates(ixs);

  for (const cand of v4) {
    if (tried.has(`4${cand}`)) continue;
    tried.add(`4${cand}`);
    const idx = VAULT_INDEXES.find((i) => safe(() => v4VaultPda(cand, i)) === authority);
    if (idx === undefined) continue;
    const acc = await reader.getAccount(cand, { encoding: "base64" });
    const data = acc.value ? base64Data(acc.value.data) : null;
    if (!acc.value || acc.value.owner !== SQUADS_V4_PROGRAM_ID || !data) continue;
    const [ms] = squads.accounts.Multisig.fromAccountInfo({
      data: Buffer.from(data),
      executable: false,
      lamports: acc.value.lamports,
      owner: V4,
      rentEpoch: 0,
    });
    const all = ms.members.map((m) => m.key.toBase58());
    const voters = ms.members.filter((m) => (m.permissions.mask & PERM_VOTE) !== 0).map((m) => m.key.toBase58());
    return {
      version: 4,
      multisig: cand,
      vaultIndex: idx,
      threshold: ms.threshold,
      voters,
      allMembers: all,
      timeLockSeconds: ms.timeLock,
      evidence: [sigEv, txEv, acc.evidenceId],
    };
  }

  for (const cand of v3) {
    if (tried.has(`3${cand}`)) continue;
    tried.add(`3${cand}`);
    const idx = [1, 2, 3, 0].find((i) => safe(() => v3VaultPda(cand, i)) === authority);
    if (idx === undefined) continue;
    const acc = await reader.getAccount(cand, { encoding: "base64" });
    const data = acc.value ? base64Data(acc.value.data) : null;
    if (!acc.value || acc.value.owner !== SQUADS_V3_PROGRAM_ID || !data) continue;
    const ms = decodeV3Multisig(data);
    if (!ms) continue;
    return {
      version: 3,
      multisig: cand,
      vaultIndex: idx,
      threshold: ms.threshold,
      voters: ms.keys,
      allMembers: ms.keys,
      timeLockSeconds: 0,
      evidence: [sigEv, txEv, acc.evidenceId],
    };
  }
  return null;
}

function safe<T>(f: () => T): T | null {
  try {
    return f();
  } catch {
    return null;
  }
}
