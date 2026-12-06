import { PublicKey } from "@solana/web3.js";
import { SQUADS_V3_PROGRAM_ID, SQUADS_V4_PROGRAM_ID, SYSTEM_PROGRAM_ID, TOKEN_PROGRAMS } from "../constants";
import type { AuthorityNode, EvidenceId } from "../types";
import { inferPdaProgram } from "./pdaOwner";
import { readProgramUpgradeAuthority } from "./program";
import { isParsed, type SolanaReader } from "./rpc";
import { detectSquadsVault } from "./squads";

export const MAX_DEPTH = 4;

export function isOnCurve(address: string): boolean {
  return PublicKey.isOnCurve(new PublicKey(address).toBytes());
}

/**
 * Keys to compromise for an m-of-n set: an attacker takes the m cheapest members.
 * Unresolved members count as 1 (cheapest possible) and mark the result as a lower bound.
 */
export function multisigKtc(threshold: number, members: AuthorityNode[]): { ktc: number | null; lowerBound: boolean } {
  if (threshold <= 0) return { ktc: 1, lowerBound: false }; // degenerate: anyone can sign
  if (members.length < threshold) return { ktc: null, lowerBound: false };
  let lowerBound = false;
  const costs = members.map((m) => {
    if (m.ktc === null) {
      lowerBound = true;
      return 1;
    }
    if (m.ktcLowerBound) lowerBound = true;
    return m.ktc;
  });
  costs.sort((a, b) => a - b);
  const ktc = costs.slice(0, threshold).reduce((s, c) => s + c, 0);
  return { ktc, lowerBound };
}

export interface ResolveContext {
  reader: SolanaReader;
  /** addresses whose recent transactions help infer PDA signers (e.g. the mint) */
  contextAddresses?: string[];
  memo?: Map<string, Promise<AuthorityNode>>;
}

const unknown = (address: string, note: string, evidence: EvidenceId[] = []): AuthorityNode => ({
  address,
  kind: "unknown",
  ktc: null,
  evidence,
  note,
});

/** Classify who controls `address`. Recursive (max depth 4), cycle-safe, never guesses. */
export async function resolveAuthority(
  ctx: ResolveContext,
  address: string | null,
  depth = 0,
  path: string[] = [],
): Promise<AuthorityNode> {
  if (!address) return { address: null, kind: "none", ktc: Infinity, evidence: [] };
  if (path.includes(address)) return unknown(address, "cycle in chain of control");
  if (depth > MAX_DEPTH) return unknown(address, `max depth ${MAX_DEPTH} reached`);

  // memoise only top-of-chain lookups that don't depend on path
  const memo = ctx.memo ?? (ctx.memo = new Map());
  const key = `${address}@${depth}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const p = resolveUncached(ctx, address, depth, [...path, address]).catch((e: unknown) =>
    unknown(address, `resolution error: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`),
  );
  memo.set(key, p);
  return p;
}

async function resolveUncached(
  ctx: ResolveContext,
  address: string,
  depth: number,
  path: string[],
): Promise<AuthorityNode> {
  const { reader } = ctx;
  const acc = await reader.getAccount(address);
  const ev = [acc.evidenceId];
  const a = acc.value;

  // 1) SPL Token native multisig (can be on- or off-curve; check owner before curve)
  if (a && TOKEN_PROGRAMS.has(a.owner) && isParsed(a.data) && a.data.parsed.type === "multisig") {
    const info = a.data.parsed.info;
    const signers = (info.signers as string[]) ?? [];
    const threshold = Number(info.numRequiredSigners);
    const members = await Promise.all(signers.map((s) => resolveAuthority(ctx, s, depth + 1, path)));
    const { ktc, lowerBound } = multisigKtc(threshold, members);
    return {
      address,
      kind: "spl_multisig",
      ktc,
      ktcLowerBound: lowerBound || undefined,
      evidence: ev,
      multisig: address,
      threshold,
      members,
      timeLockSeconds: 0,
    };
  }

  // 2) On-curve: an ed25519 key someone holds
  if (isOnCurve(address)) {
    return { address, kind: "wallet", ktc: 1, evidence: ev };
  }

  // 3) Off-curve: Squads vault? (vaults are system-owned or don't exist yet)
  if (!a || a.owner === SYSTEM_PROGRAM_ID) {
    const sq = await detectSquadsVault(reader, address);
    if (sq) {
      const members = await Promise.all(sq.voters.map((m) => resolveAuthority(ctx, m, depth + 1, path)));
      const { ktc, lowerBound } = multisigKtc(sq.threshold, members);
      return {
        address,
        kind: "squads",
        ktc,
        ktcLowerBound: lowerBound || undefined,
        evidence: [...ev, ...sq.evidence],
        multisig: sq.multisig,
        squadsVersion: sq.version,
        threshold: sq.threshold,
        members,
        timeLockSeconds: sq.timeLockSeconds,
      };
    }
  }
  if (a && (a.owner === SQUADS_V4_PROGRAM_ID || a.owner === SQUADS_V3_PROGRAM_ID)) {
    return unknown(address, "Squads-owned account used directly as authority", ev);
  }

  // 4) PDA: find the signing program, then follow that program's upgrade authority
  const signer = await inferPdaProgram(reader, address, {
    accountOwner: a?.owner ?? null,
    accountEvidence: acc.evidenceId,
    contextAddresses: ctx.contextAddresses,
  });
  if (!signer) return unknown(address, "off-curve address; signing program not found", ev);

  const programAuthority = await resolveProgramAuthority(ctx, signer.program, depth + 1, path);
  return {
    address,
    kind: "pda",
    ktc: programAuthority.ktc,
    ktcLowerBound: programAuthority.ktcLowerBound,
    evidence: [...ev, ...signer.evidence],
    program: signer.program,
    programAuthority,
    inferred: true,
    inferredFrom: signer.inferredFrom,
  };
}

/** Upgrade authority of a program, as an authority node (final => KtC ∞). */
export async function resolveProgramAuthority(
  ctx: ResolveContext,
  programId: string,
  depth = 0,
  path: string[] = [],
): Promise<AuthorityNode> {
  if (path.includes(`program:${programId}`)) return unknown(programId, "cycle in chain of control");
  const up = await readProgramUpgradeAuthority(ctx.reader, programId);
  if (up.status === "final") {
    return { address: null, kind: "final", ktc: Infinity, evidence: up.evidence, program: programId, note: up.reason };
  }
  if (up.status === "not_program") return unknown(programId, `not a program: ${up.reason}`, up.evidence);
  const node = await resolveAuthority(ctx, up.authority, depth, [...path, `program:${programId}`]);
  return { ...node, evidence: [...up.evidence, ...node.evidence] };
}

/** Time lock on the path that decides the KtC (multisig directly, or behind a PDA). */
export function effectiveTimeLock(n: AuthorityNode): number {
  if (n.kind === "spl_multisig" || n.kind === "squads") return n.timeLockSeconds ?? 0;
  if (n.kind === "pda" && n.programAuthority) return effectiveTimeLock(n.programAuthority);
  return 0;
}
