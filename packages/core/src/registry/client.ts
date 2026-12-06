import { sha256 } from "@noble/hashes/sha2.js";

/**
 * Where "this key has a registered post-quantum backup" comes from.
 * Phase 1: empty. Phase 4: the devnet prototype registry. Later: the native Solana program.
 */
export interface RegistrySource {
  readonly name: string;
  isRegistered(pubkey: string): boolean;
}

export class EmptyRegistry implements RegistrySource {
  readonly name = "none";
  isRegistered(): boolean {
    return false;
  }
}

export class StaticRegistry implements RegistrySource {
  private keys: Set<string>;
  constructor(
    keys: Iterable<string>,
    readonly name = "static",
  ) {
    this.keys = new Set(keys);
  }
  isRegistered(pubkey: string): boolean {
    return this.keys.has(pubkey);
  }
}

export const SCHEME = { falcon512: 1, mlDsa44: 2, slhDsa128s: 4 } as const;
export type SchemeId = (typeof SCHEME)[keyof typeof SCHEME];

/**
 * commitment = sha256( concat over entries sorted by scheme_id of (scheme_id:u8 || pubkey_bytes) )
 * schemes   = bitmask of the scheme ids present
 */
export function computeCommitment(entries: { scheme: SchemeId; publicKey: Uint8Array }[]): {
  commitment: Uint8Array;
  schemes: number;
} {
  const ids = entries.map((e) => e.scheme);
  if (new Set(ids).size !== ids.length) throw new Error("duplicate scheme in commitment entries");
  const sorted = [...entries].sort((a, b) => a.scheme - b.scheme);
  const total = sorted.reduce((n, e) => n + 1 + e.publicKey.length, 0);
  const buf = new Uint8Array(total);
  let o = 0;
  for (const e of sorted) {
    buf[o++] = e.scheme;
    buf.set(e.publicKey, o);
    o += e.publicKey.length;
  }
  return { commitment: sha256(buf), schemes: sorted.reduce((m, e) => m | e.scheme, 0) };
}
