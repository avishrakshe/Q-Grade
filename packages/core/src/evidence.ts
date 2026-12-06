import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import type { Evidence, EvidenceId } from "./types";

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

/** Stable JSON (sorted keys) so identical responses hash identically. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
    .join(",")}}`;
}

export type EvidenceInput = Omit<Evidence, "id" | "sha256">;

/**
 * Evidence store: every number shown in the UI traces back to one of these.
 * Id = source + hash of (request, response), so the same response gives the same id.
 */
export class EvidenceStore {
  private items = new Map<EvidenceId, Evidence>();

  add(input: EvidenceInput, body: unknown): EvidenceId {
    const bodyText = typeof body === "string" ? body : stableStringify(body);
    const hash = sha256Hex(bodyText);
    const reqHash = sha256Hex(stableStringify([input.source, input.path, input.method, input.params]));
    const id = `${input.source === "coingecko" ? "cg" : input.source === "solana-rpc" ? "rpc" : "drv"}_${reqHash.slice(0, 8)}${hash.slice(0, 8)}`;
    if (!this.items.has(id)) this.items.set(id, { ...input, id, sha256: hash });
    return id;
  }

  /** Re-insert a previously created record (e.g. from a cache hit). */
  put(e: Evidence): EvidenceId {
    if (!this.items.has(e.id)) this.items.set(e.id, e);
    return e.id;
  }

  get(id: EvidenceId): Evidence | undefined {
    return this.items.get(id);
  }

  all(): Evidence[] {
    return [...this.items.values()];
  }

  get size(): number {
    return this.items.size;
  }
}
