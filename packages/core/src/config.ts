import { PUBLIC_MAINNET_RPC } from "./constants";

const PLACEHOLDER = /YOUR_KEY|your_key_here/i;

/** SOLANA_RPC_URL, or the public mainnet RPC when unset / still the placeholder. */
export function resolveRpcUrl(env: Record<string, string | undefined>): { url: string; isPublic: boolean } {
  const v = env.SOLANA_RPC_URL?.trim();
  if (!v || PLACEHOLDER.test(v)) return { url: PUBLIC_MAINNET_RPC, isPublic: true };
  return { url: v, isPublic: false };
}

export function requireCgKey(env: Record<string, string | undefined>): string {
  const k = env.COINGECKO_API_KEY?.trim();
  if (!k || PLACEHOLDER.test(k)) throw new Error("COINGECKO_API_KEY missing — set it in .env");
  return k;
}
