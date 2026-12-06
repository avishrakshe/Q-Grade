import * as squads from "@sqds/multisig";
import { PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { SQUADS_V3_PROGRAM_ID, SQUADS_V4_PROGRAM_ID } from "../constants";
import type { EvidenceId } from "../types";
import { base64Data, type ParsedIx, type SolanaReader } from "./rpc";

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
 * A vault doesn't store its multisig. Find it by looking at recent transactions that touch the
 * vault, collecting accounts passed to Squads instructions, and re-deriving the vault PDA for
 * indexes 0–3 until one matches. Only a confirmed derivation counts.
 */
export async function detectSquadsVault(
  reader: SolanaReader,
  authority: string,
  opts: { signatureLimit?: number; maxTx?: number } = {},
): Promise<SquadsMultisig | null> {
  const { sigs, evidenceId: sigEv } = await reader.getSignatures(authority, opts.signatureLimit ?? 50);
  const ok = sigs.filter((s) => !s.err).slice(0, opts.maxTx ?? 20);
  const tried = new Set<string>();

  for (const s of ok) {
    const { tx, evidenceId: txEv } = await reader.getTransaction(s.signature);
    if (!tx) continue;
    const ixs = [
      ...tx.transaction.message.instructions,
      ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions),
    ];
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
