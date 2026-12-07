// Server-side clients. The CoinGecko key is read from process.env here and never sent to the browser.
import {
  CgClient,
  DedupeTransport,
  EmptyRegistry,
  EvidenceStore,
  HttpTransport,
  MemoryCache,
  SolanaReader,
  loadDevnetRegistry,
  requireCgKey,
  resolveRpcUrl,
  type RegistrySource,
} from "@q-grade/core";
import { REGISTRY_PROGRAM_ID, REGISTRY_RPC_URL } from "./cluster";

const cgCache = new MemoryCache(5000);
const { url, isPublic } = resolveRpcUrl(process.env);
const transport = new DedupeTransport(
  new HttpTransport(url, isPublic ? { perSecond: 4, concurrency: 3, heavyPerSecond: 1 } : { perSecond: 8, concurrency: 5, heavyPerSecond: 4 }),
);

/** Evidence from live lookups, kept in memory so /evidence/[id] can show it (bounded). */
let liveEvidence = new EvidenceStore();
export function getLiveEvidence(id: string) {
  return liveEvidence.get(id);
}

export function clients(): { cg: CgClient; reader: SolanaReader; evidence: EvidenceStore } {
  if (liveEvidence.size > 50_000) liveEvidence = new EvidenceStore();
  const evidence = liveEvidence;
  return {
    cg: new CgClient({ apiKey: requireCgKey(process.env), baseUrl: process.env.COINGECKO_BASE_URL?.trim() || undefined, evidence, cache: cgCache }),
    reader: new SolanaReader(transport, evidence),
    evidence,
  };
}

/** Devnet backup registry, refreshed at most every 5 minutes. Unreachable registry → nothing counts as protected. */
let reg: { at: number; value: Promise<RegistrySource> } | null = null;
export function registry(): Promise<RegistrySource> {
  if (!reg || Date.now() - reg.at > 5 * 60_000) {
    const reader = new SolanaReader(new HttpTransport(REGISTRY_RPC_URL, { perSecond: 2, concurrency: 1 }), liveEvidence);
    reg = {
      at: Date.now(),
      value: loadDevnetRegistry(reader, REGISTRY_PROGRAM_ID)
        .then((r) => r.registry as RegistrySource)
        .catch(() => new EmptyRegistry()),
    };
  }
  return reg.value;
}

export const rpcIsPublic = isPublic;
