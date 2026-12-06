// Records live RPC + CoinGecko responses into data/fixtures/ so tests run offline.
// Usage: pnpm fixtures:record [caseName...]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BPF_LOADER_UPGRADEABLE_ID,
  CgClient,
  EmptyRegistry,
  EvidenceStore,
  HttpTransport,
  RecordingTransport,
  SQUADS_V3_PROGRAM_ID,
  SQUADS_V4_PROGRAM_ID,
  SolanaReader,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  cg,
  rateProgram,
  rateToken,
  redactUrl,
  requireCgKey,
  resolveRpcUrl,
  type CachedResponse,
  type ResponseCache,
} from "@q-grade/core";
import { loadRepoEnv } from "@q-grade/core/node";
import { CG_FIXTURE_MINTS, FIXTURE_CASES } from "../packages/core/test/cases";

const root = loadRepoEnv();
const outDir = join(root, "data", "fixtures");
mkdirSync(join(outDir, "rpc"), { recursive: true });
mkdirSync(join(outDir, "cg"), { recursive: true });

const { url, isPublic } = resolveRpcUrl(process.env);
console.log(`RPC: ${redactUrl(url)}${isPublic ? " (public — slow, set SOLANA_RPC_URL for speed)" : ""}`);
const live = new HttpTransport(url, isPublic ? { perSecond: 4, concurrency: 2, heavyPerSecond: 1 } : { perSecond: 20, concurrency: 6 });

const only = process.argv.slice(2);
const save = (name: string, recordedAt: string, rpc: Record<string, unknown>) => {
  const f = join(outDir, "rpc", `${name}.json`);
  writeFileSync(f, JSON.stringify({ recordedAt, rpc }, null, 1));
  console.log(`  wrote ${f} (${Object.keys(rpc).length} responses)`);
};

// 1) hard-coded addresses
if (!only.length || only.includes("addresses")) {
  const rec = new RecordingTransport(live);
  const reader = new SolanaReader(rec, new EvidenceStore());
  const dex = JSON.parse(readFileSync(join(root, "data", "dex-programs.json"), "utf8")) as {
    programs: { programId: string }[];
  };
  const ids = [
    TOKEN_PROGRAM_ID,
    TOKEN_2022_PROGRAM_ID,
    BPF_LOADER_UPGRADEABLE_ID,
    SQUADS_V4_PROGRAM_ID,
    SQUADS_V3_PROGRAM_ID,
    ...dex.programs.map((p) => p.programId),
  ];
  console.log("addresses");
  for (const id of ids) await reader.getAccount(id, { encoding: "base64", dataSlice: { offset: 0, length: 0 } });
  save("addresses", new Date().toISOString(), rec.recorded);
}

// 2) rating cases
for (const c of FIXTURE_CASES) {
  if (only.length && !only.includes(c.name)) continue;
  console.log(`${c.name}: ${c.description}`);
  const now = new Date();
  const rec = new RecordingTransport(live);
  const deps = { reader: new SolanaReader(rec, new EvidenceStore(), () => now), registry: new EmptyRegistry(), now };
  const r = c.kind === "token" ? await rateToken(deps, c.address) : await rateProgram(deps, c.address);
  console.log(`  grade ${r.grade}  ktc ${r.ktc}  powers ${r.powers.map((p) => `${p.type}:${p.authority.kind}`).join(", ")}`);
  save(c.name, now.toISOString(), rec.recorded);
}

// 3) CoinGecko token data
if (!only.length || only.includes("cg")) {
  const captured: Record<string, CachedResponse> = {};
  const recCache: ResponseCache = {
    get: async () => undefined,
    set: async (k, v) => {
      captured[k] = v;
    },
  };
  const client = new CgClient({
    apiKey: requireCgKey(process.env),
    baseUrl: process.env.COINGECKO_BASE_URL,
    evidence: new EvidenceStore(),
    cache: recCache,
  });
  await cg.tokensMulti(client, CG_FIXTURE_MINTS);
  await cg.tokenInfo(client, CG_FIXTURE_MINTS[0]!);
  const f = join(outDir, "cg", "responses.json");
  const text = JSON.stringify(captured, null, 1);
  if (/CG-[A-Za-z0-9]{10,}/.test(text)) throw new Error("refusing to write: response contains something that looks like an API key");
  writeFileSync(f, text);
  console.log(`cg: wrote ${f} (${Object.keys(captured).length} responses)`);
}
