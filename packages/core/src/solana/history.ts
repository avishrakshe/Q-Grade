import { BPF_LOADER_UPGRADEABLE_ID, TOKEN_PROGRAMS } from "../constants";
import type { EvidenceId } from "../types";
import type { ParsedIx, ParsedTx, SolanaReader } from "./rpc";

export interface AuthorityChangeEvent {
  signature: string;
  blockTime: number;
  type: string; // setAuthority / upgrade / setAuthorityChecked
  authorityType?: string;
}

export interface ChangeCheck {
  /** true: a change was seen; false: full window covered, none seen; null: window not fully covered */
  changed: boolean | null;
  events: AuthorityChangeEvent[];
  evidence: EvidenceId[];
}

export function authorityChangesInTx(tx: ParsedTx, address: string): { type: string; authorityType?: string }[] {
  const ixs: ParsedIx[] = [
    ...tx.transaction.message.instructions,
    ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions),
  ];
  const out: { type: string; authorityType?: string }[] = [];
  for (const ix of ixs) {
    if (!ix.parsed || typeof ix.parsed === "string") continue;
    const { type, info } = ix.parsed;
    if (TOKEN_PROGRAMS.has(ix.programId) && type === "setAuthority" && (info.mint === address || info.account === address)) {
      out.push({ type, authorityType: String(info.authorityType ?? "") });
    }
    if (ix.programId === BPF_LOADER_UPGRADEABLE_ID) {
      const target = info.programDataAccount ?? info.account ?? info.programData;
      if ((type === "upgrade" || type === "setAuthority" || type === "setAuthorityChecked") && target === address) {
        out.push({ type });
      }
    }
  }
  return out;
}

/**
 * Authority changes on a mint or programdata account within `days`.
 * Busy mints have more signatures than we page through; if the window isn't fully covered and no
 * change was seen, the answer is `null` (unknown), never `false`.
 */
export async function recentAuthorityChanges(
  reader: SolanaReader,
  address: string,
  now: Date,
  opts: { days?: number; signatureLimit?: number; maxTx?: number } = {},
): Promise<ChangeCheck> {
  const days = opts.days ?? 30;
  const since = now.getTime() / 1000 - days * 86400;
  const limit = opts.signatureLimit ?? 100;
  const { sigs, evidenceId } = await reader.getSignatures(address, limit);
  const evidence: EvidenceId[] = [evidenceId];
  const inWindow = sigs.filter((s) => !s.err && s.blockTime !== null && s.blockTime >= since);
  const coversWindow =
    sigs.length < limit || (sigs.length > 0 && (sigs[sigs.length - 1]!.blockTime ?? Infinity) < since);

  const maxTx = opts.maxTx ?? 40;
  const events: AuthorityChangeEvent[] = [];
  for (const s of inWindow.slice(0, maxTx)) {
    const { tx, evidenceId: txEv } = await reader.getTransaction(s.signature);
    if (!tx) continue;
    const found = authorityChangesInTx(tx, address);
    if (found.length) {
      evidence.push(txEv);
      for (const f of found) events.push({ signature: s.signature, blockTime: s.blockTime!, ...f });
    }
  }
  const fullyScanned = coversWindow && inWindow.length <= maxTx;
  return { changed: events.length ? true : fullyScanned ? false : null, events, evidence };
}
