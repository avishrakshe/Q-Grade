import { INFRA_PROGRAMS, LOADERS, SQUADS_V3_PROGRAM_ID, SQUADS_V4_PROGRAM_ID, SYSTEM_PROGRAM_ID } from "../constants";
import type { EvidenceId } from "../types";
import type { ParsedIx, ParsedTx, SolanaReader } from "./rpc";

export interface PdaOwnerResult {
  program: string;
  /** "account-owner" or the transaction signature it was inferred from */
  inferredFrom: string;
  evidence: EvidenceId[];
}

const AUTH_KEY = /^(mintAuthority|freezeAuthority|authority|multisigAuthority|delegate|owner|upgradeAuthority)$/;

/** Does a parsed instruction use `pda` as its signing authority? */
function usesAsAuthority(ix: ParsedIx, pda: string): boolean {
  if (!ix.parsed || typeof ix.parsed === "string") return false;
  return Object.entries(ix.parsed.info).some(([k, v]) => v === pda && AUTH_KEY.test(k));
}

/**
 * Find the program that invoked an inner instruction: the closest earlier instruction in the same
 * inner group with stackHeight one lower, or the top-level instruction for stackHeight 2.
 */
function invokerOf(tx: ParsedTx, groupIndex: number, inner: ParsedIx[], pos: number): string | undefined {
  const top = tx.transaction.message.instructions[groupIndex]?.programId;
  const h = inner[pos]?.stackHeight;
  if (!h || h <= 2) return top;
  for (let i = pos - 1; i >= 0; i--) if (inner[i]?.stackHeight === h - 1) return inner[i]!.programId;
  return top;
}

export function invokersUsingAuthority(tx: ParsedTx, pda: string): string[] {
  const out: string[] = [];
  for (const g of tx.meta?.innerInstructions ?? []) {
    g.instructions.forEach((ix, pos) => {
      if (usesAsAuthority(ix, pda)) {
        const p = invokerOf(tx, g.index, g.instructions, pos);
        if (p) out.push(p);
      }
    });
  }
  return out;
}

/**
 * Infer which program signs for a PDA.
 * 1. If the PDA is a data account owned by a program, that program created it (inferred: account-owner).
 * 2. Otherwise read recent transactions (on the mint first, then the PDA itself) and find instructions
 *    that use the PDA as authority; the program that invoked them via CPI is the signer.
 * Always marked inferred. Returns null when nothing conclusive is found.
 */
export async function inferPdaProgram(
  reader: SolanaReader,
  pda: string,
  opts: { accountOwner?: string | null; accountEvidence?: EvidenceId; contextAddresses?: string[]; maxTx?: number } = {},
): Promise<PdaOwnerResult | null> {
  const owner = opts.accountOwner;
  if (
    owner &&
    owner !== SYSTEM_PROGRAM_ID &&
    !INFRA_PROGRAMS.has(owner) &&
    !LOADERS.has(owner) &&
    owner !== SQUADS_V4_PROGRAM_ID &&
    owner !== SQUADS_V3_PROGRAM_ID
  ) {
    return { program: owner, inferredFrom: "account-owner", evidence: opts.accountEvidence ? [opts.accountEvidence] : [] };
  }

  const maxTx = opts.maxTx ?? 8;
  const seen = new Set<string>();
  for (const addr of [...(opts.contextAddresses ?? []), pda]) {
    const { sigs, evidenceId: sigEv } = await reader.getSignatures(addr, 25);
    for (const s of sigs.filter((x) => !x.err).slice(0, maxTx)) {
      if (seen.has(s.signature)) continue;
      seen.add(s.signature);
      const { tx, evidenceId } = await reader.getTransaction(s.signature);
      if (!tx) continue;
      const candidates = invokersUsingAuthority(tx, pda).filter((p) => !INFRA_PROGRAMS.has(p));
      if (candidates.length) {
        return { program: candidates[0]!, inferredFrom: s.signature, evidence: [sigEv, evidenceId] };
      }
    }
  }
  return null;
}
