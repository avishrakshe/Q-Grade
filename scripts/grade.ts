// Live grading of mints / programs. Usage:
//   pnpm grade                      -> the default demo set
//   pnpm grade <mint|program> ...   -> anything else
import {
  CgClient,
  EmptyRegistry,
  EvidenceStore,
  HttpTransport,
  SolanaReader,
  cg,
  marketCapOf,
  rateProgram,
  rateToken,
  redactUrl,
  requireCgKey,
  resolveRpcUrl,
  type AssetRating,
  type AuthorityNode,
} from "@q-grade/core";
import { loadRepoEnv } from "@q-grade/core/node";
import { FIXTURE_CASES } from "../packages/core/test/cases";

loadRepoEnv();
const { url, isPublic } = resolveRpcUrl(process.env);
console.log(`RPC ${redactUrl(url)}${isPublic ? " (public)" : ""}\n`);

const evidence = new EvidenceStore();
const now = new Date();
const reader = new SolanaReader(
  new HttpTransport(url, isPublic ? { perSecond: 4, concurrency: 2, heavyPerSecond: 1 } : { perSecond: 20, concurrency: 6 }),
  evidence,
);
const deps = { reader, registry: new EmptyRegistry(), now };
const client = new CgClient({ apiKey: requireCgKey(process.env), baseUrl: process.env.COINGECKO_BASE_URL, evidence });

const args = process.argv.slice(2);
const targets = args.length
  ? args.map((a) => ({ address: a, kind: "auto" as const, name: a.slice(0, 6) }))
  : FIXTURE_CASES.map((c) => ({ address: c.address, kind: c.kind, name: c.name }));

const fmtKtc = (k: number | null) => (k === null ? "?" : k === Infinity ? "∞" : String(k));
const fmtUsd = (v: number | null) => (v === null ? "NR" : `$${(v / 1e6).toFixed(1)}M`);

function chain(n: AuthorityNode, indent = "      "): string {
  const head =
    n.kind === "none" || n.kind === "final"
      ? n.kind
      : `${n.kind} ${n.address ?? ""} ktc=${fmtKtc(n.ktc)}${n.ktcLowerBound ? "+" : ""}` +
        (n.threshold !== undefined ? ` ${n.threshold}-of-${n.members?.length}` : "") +
        (n.squadsVersion ? ` squads-v${n.squadsVersion}` : "") +
        (n.timeLockSeconds ? ` timelock=${n.timeLockSeconds}s` : "") +
        (n.program ? ` program=${n.program}` : "") +
        (n.inferred ? ` (inferred: ${n.inferredFrom?.slice(0, 16)})` : "") +
        (n.note ? ` — ${n.note}` : "");
  const sub = n.programAuthority ? `\n${indent}└ upgrade authority: ${chain(n.programAuthority, indent + "  ")}` : "";
  return head + sub;
}

const tokenTargets = targets.filter((t) => t.kind !== "program").map((t) => t.address);
const { tokens } = await cg.tokensMulti(client, tokenTargets);

for (const t of targets) {
  let r: AssetRating;
  try {
    const td = tokens.get(t.address);
    if (t.kind === "program") r = await rateProgram(deps, t.address);
    else {
      try {
        r = await rateToken(deps, t.address, marketCapOf(td?.data, td?.evidenceId ?? null));
      } catch (e) {
        if (t.kind === "auto") r = await rateProgram(deps, t.address);
        else throw e;
      }
    }
  } catch (e) {
    console.log(`${t.name}  ERROR ${e instanceof Error ? e.message : e}\n`);
    continue;
  }
  const sym = tokens.get(t.address)?.data.attributes.symbol ?? t.name;
  console.log(
    `${sym.padEnd(10)} ${r.grade.padEnd(4)} ktc=${fmtKtc(r.ktc).padEnd(3)} worst=${r.worstPower ?? "-"}  ` +
      `cap=${fmtUsd(r.marketCap.usd)}${r.marketCap.basis === "fdv" ? " (FDV)" : ""}  QAMC=${fmtUsd(r.qamcUsd)}  ${r.asset}`,
  );
  for (const p of r.powers) {
    const ch = p.changedRecently === true ? " CHANGED<30d" : p.changedRecently === null && p.authority.ktc === 1 && (p.type === "upgrade" || p.type === "permanent_delegate") ? " (30d history: not fully covered)" : "";
    console.log(`   ${p.type.padEnd(18)} ${p.program ? `[${p.program.slice(0, 8)}] ` : ""}${chain(p.authority)}${ch}`);
  }
  console.log();
}
console.log(`${evidence.size} evidence records`);
