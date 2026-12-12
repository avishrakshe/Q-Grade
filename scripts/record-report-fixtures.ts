// Records real RPC + CoinGecko responses for the Quantum Exposure Report tests (data/fixtures/report/<name>.json).
// Five mints: wrapped SOL, USDC, JUP, BONK, and the base token of the newest Solana pool on CoinGecko's megafilter.
// Usage: pnpm fixtures:report
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CgClient,
  EmptyRegistry,
  EvidenceStore,
  HttpTransport,
  RecordingTransport,
  SolanaReader,
  cg,
  exposureReport,
  marketCapOf,
  rateToken,
  requireCgKey,
  resolveRpcUrl,
  stripNetwork,
  type CachedResponse,
  type ResponseCache,
} from "@q-grade/core";
import { loadRepoEnv } from "@q-grade/core/node";
import { REPORT_CASES } from "../packages/core/test/reportCases";

const root = loadRepoEnv();
const outDir = join(root, "data", "fixtures", "report");
mkdirSync(outDir, { recursive: true });
const { url, isPublic } = resolveRpcUrl(process.env);
const live = new HttpTransport(url, isPublic ? { perSecond: 4, concurrency: 2, heavyPerSecond: 1 } : { perSecond: 20, concurrency: 6 });

function recordingClient(captured: Record<string, CachedResponse>, evidence: EvidenceStore) {
  const cache: ResponseCache = {
    get: async (k) => captured[k],
    set: async (k, v) => {
      captured[k] = v;
    },
  };
  return new CgClient({ apiKey: requireCgKey(process.env), baseUrl: process.env.COINGECKO_BASE_URL?.trim() || undefined, evidence, cache });
}

// resolve the "fresh pool" case from megafilter (newest pools first, some liquidity, base token on Solana)
const cases = [...REPORT_CASES];
{
  const probe = recordingClient({}, new EvidenceStore());
  const mf = await cg.megafilterSolana(probe, { sort: "pool_created_at_desc", include: ["base_token"], reserveMinUsd: 10_000 });
  const base = mf.data.data.map((p) => stripNetwork(p.relationships?.base_token?.data?.id)).find((m) => m && !m.startsWith("So111"));
  if (!base) throw new Error("megafilter returned no fresh pool");
  cases.push({ name: "fresh-pool", mint: base, note: `base token of the newest megafilter pool at ${new Date().toISOString()}` });
}

for (const c of cases) {
  const now = new Date();
  const evidence = new EvidenceStore();
  const capturedCg: Record<string, CachedResponse> = {};
  const client = recordingClient(capturedCg, evidence);
  const rec = new RecordingTransport(live);
  const reader = new SolanaReader(rec, evidence, () => now);
  const { tokens } = await cg.tokensMulti(client, [c.mint]);
  const td = tokens.get(c.mint);
  const rating = await rateToken({ reader, registry: new EmptyRegistry(), now, checkHistory: false }, c.mint, marketCapOf(td?.data, td?.evidenceId ?? null));
  const report = await exposureReport({ cg: client, now, evidence: (id) => evidence.get(id) }, { ...rating, symbol: td?.data.attributes.symbol ?? null });
  const text = JSON.stringify({ name: c.name, mint: c.mint, note: c.note, recordedAt: now.toISOString(), rpc: rec.recorded, cg: capturedCg }, null, 1);
  if (/CG-[A-Za-z0-9]{10,}/.test(text)) throw new Error("refusing to write: response contains something that looks like an API key");
  writeFileSync(join(outDir, `${c.name}.json`), text);
  console.log(`${c.name.padEnd(11)} ${report.grade.padEnd(4)} keypair% ${report.holders.keypairPercent?.toFixed(1)}  top10 ${report.security.top10Percent}  pools ${report.pools.length}`);
  console.log(`            ${report.summary}`);
}
