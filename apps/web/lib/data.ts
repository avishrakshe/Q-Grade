// Server-only snapshot access. Snapshots are written by `pnpm scan` into <repo>/data/snapshots.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { snapshotReviver, type Evidence, type Snapshot, type SnapshotAsset } from "@q-grade/core";

// The snapshot files are shipped via outputFileTracingIncludes (next.config.ts), so these
// dynamic paths are excluded from tracing (otherwise the whole repo would be traced).
function snapshotDir(): string {
  const candidates = [
    path.join(/*turbopackIgnore: true*/ process.cwd(), "..", "..", "data", "snapshots"),
    path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "snapshots"),
  ];
  return candidates.find((d) => existsSync(d)) ?? candidates[0]!;
}
const DIR = snapshotDir();

function readJson<T>(file: string, reviver?: (k: string, v: unknown) => unknown): T | null {
  const p = path.join(/*turbopackIgnore: true*/ DIR, file);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8"), reviver) as T;
}

// Read once at module scope: the snapshot is the same for every request until the next scan/deploy.
export const snapshot: Snapshot | null = readJson<Snapshot>("latest.json", snapshotReviver);

const byAddress = new Map<string, SnapshotAsset>((snapshot?.assets ?? []).map((a) => [a.asset, a]));
export function getAsset(address: string): SnapshotAsset | undefined {
  return byAddress.get(address);
}

let evidence: Record<string, Evidence> | null = null;
export function getEvidence(id: string): Evidence | undefined {
  evidence ??= readJson<Record<string, Evidence>>("evidence-latest.json") ?? {};
  return evidence[id];
}

/** Snapshot history: one point per daily file. */
export function history(): { date: string; valueAtRiskUsd: number; exposedValueUsd: number; rated: number }[] {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .flatMap((f) => {
      const s = readJson<Snapshot>(f, snapshotReviver);
      return s ? [{ date: f.slice(0, 10), valueAtRiskUsd: s.totals.valueAtRiskUsd, exposedValueUsd: s.totals.exposedValueUsd, rated: s.totals.rated }] : [];
    });
}
