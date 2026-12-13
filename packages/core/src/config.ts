import { PUBLIC_MAINNET_RPC } from "./constants";

const PLACEHOLDER = /YOUR_KEY|your_key_here/i;

/** SOLANA_RPC_URL, or the public mainnet RPC when unset / still the placeholder. */
export function resolveRpcUrl(env: Record<string, string | undefined>): { url: string; isPublic: boolean } {
  const v = env.SOLANA_RPC_URL?.trim().replace(/^\uFEFF/, "");
  if (!v || PLACEHOLDER.test(v)) return { url: PUBLIC_MAINNET_RPC, isPublic: true };
  // a value that isn't an http(s) URL (e.g. "False" from a bad env paste) must not break every live lookup
  if (!/^https?:\/\/[^\s]+$/i.test(v)) {
    console.warn("SOLANA_RPC_URL is not an http(s) URL; using the public mainnet RPC instead");
    return { url: PUBLIC_MAINNET_RPC, isPublic: true };
  }
  return { url: v, isPublic: false };
}

export function requireCgKey(env: Record<string, string | undefined>): string {
  const k = env.COINGECKO_API_KEY?.trim();
  if (!k || PLACEHOLDER.test(k)) throw new Error("COINGECKO_API_KEY missing — set it in .env");
  return k;
}
