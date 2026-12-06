import type { RegistrySource } from "../registry/client";
import { resolveAuthority, resolveProgramAuthority, type ResolveContext } from "../solana/classify";
import { recentAuthorityChanges } from "../solana/history";
import { readMint } from "../solana/mint";
import { readProgramUpgradeAuthority } from "../solana/program";
import type { SolanaReader } from "../solana/rpc";
import {
  POWER_WEIGHTS,
  type AssetRating,
  type AuthorityNode,
  type MarketCap,
  type MintInfo,
  type Power,
  type PowerType,
} from "../types";
import { gradeAsset, isProtected, qamc } from "./grade";

export interface RateDeps {
  reader: SolanaReader;
  registry: RegistrySource;
  now: Date;
  /** look up authority changes in the last 30 days for single-key C candidates (grade D). Default true */
  checkHistory?: boolean;
}

function makePower(
  type: PowerType,
  authority: AuthorityNode,
  reason: string,
  registry: RegistrySource,
  program?: string,
): Power {
  return {
    type,
    weight: POWER_WEIGHTS[type],
    authority,
    program,
    reason,
    changedRecently: null,
    protected: isProtected(authority, registry),
  };
}

/** Every PDA in a chain hands control to a program; that program's upgrade authority is a power too. */
function collectPdaPrograms(n: AuthorityNode, out: Map<string, AuthorityNode>) {
  if (n.kind === "pda" && n.program && n.programAuthority && !out.has(n.program)) {
    out.set(n.program, n.programAuthority);
    collectPdaPrograms(n.programAuthority, out);
  }
  for (const m of n.members ?? []) collectPdaPrograms(m, out);
}

async function addHistory(deps: RateDeps, powers: Power[], mint?: string) {
  if (deps.checkHistory === false) return;
  for (const p of powers) {
    const singleKey = p.authority.ktc === 1;
    if (!singleKey || (p.type !== "upgrade" && p.type !== "permanent_delegate")) continue;
    let target: string | null = null;
    if (p.type === "permanent_delegate") target = mint ?? null;
    else if (p.program) {
      const up = await readProgramUpgradeAuthority(deps.reader, p.program);
      target = up.status !== "not_program" ? up.programData : null;
    }
    if (!target) continue;
    const h = await recentAuthorityChanges(deps.reader, target, deps.now);
    p.changedRecently = h.changed;
    p.changeEvidence = h.evidence;
  }
}

export async function tokenPowers(deps: RateDeps, mint: MintInfo): Promise<Power[]> {
  const ctx: ResolveContext = { reader: deps.reader, contextAddresses: [mint.mint] };
  const [mintA, freezeA, delegateA] = await Promise.all([
    resolveAuthority(ctx, mint.mintAuthority),
    resolveAuthority(ctx, mint.freezeAuthority),
    mint.permanentDelegate ? resolveAuthority(ctx, mint.permanentDelegate) : Promise.resolve(null),
  ]);
  const powers: Power[] = [
    makePower("mint", mintA, "mint authority", deps.registry),
    makePower("freeze", freezeA, "freeze authority", deps.registry),
  ];
  if (delegateA) powers.push(makePower("permanent_delegate", delegateA, "Token-2022 permanent delegate", deps.registry));

  const programs = new Map<string, AuthorityNode>();
  for (const p of powers) collectPdaPrograms(p.authority, programs);
  for (const [program, auth] of programs)
    powers.push(makePower("upgrade", auth, "upgrade authority of the program behind a PDA authority", deps.registry, program));

  await addHistory(deps, powers, mint.mint);
  return powers;
}

export async function programPowers(deps: RateDeps, programId: string): Promise<Power[]> {
  const ctx: ResolveContext = { reader: deps.reader };
  const auth = await resolveProgramAuthority(ctx, programId);
  const powers = [makePower("upgrade", auth, "program upgrade authority", deps.registry, programId)];
  const nested = new Map<string, AuthorityNode>();
  collectPdaPrograms(auth, nested);
  for (const [program, a] of nested)
    if (program !== programId)
      powers.push(makePower("upgrade", a, "upgrade authority of the program behind a PDA authority", deps.registry, program));
  await addHistory(deps, powers);
  return powers;
}

function assemble(
  asset: string,
  assetType: "token" | "program",
  powers: Power[],
  marketCap: MarketCap,
  now: Date,
): AssetRating {
  const g = gradeAsset(powers);
  const q = qamc(marketCap.usd, powers);
  return {
    asset,
    assetType,
    grade: g.grade,
    ktc: g.ktc,
    worstPower: g.worstPower,
    powers,
    marketCap,
    qamcUsd: q.qamcUsd,
    valueAtRiskUsd: q.valueAtRiskUsd,
    ratedAt: now.toISOString(),
  };
}

const NO_CAP: MarketCap = { usd: null, basis: null, evidenceId: null };

export async function rateToken(
  deps: RateDeps,
  mintAddress: string,
  marketCap: MarketCap = NO_CAP,
): Promise<AssetRating & { mintInfo: MintInfo }> {
  const mintInfo = await readMint(deps.reader, mintAddress);
  const powers = await tokenPowers(deps, mintInfo);
  return { ...assemble(mintAddress, "token", powers, marketCap, deps.now), mintInfo };
}

export async function rateProgram(deps: RateDeps, programId: string, value: MarketCap = NO_CAP): Promise<AssetRating> {
  const powers = await programPowers(deps, programId);
  return assemble(programId, "program", powers, value, deps.now);
}
