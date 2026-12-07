// Where onchain writes go. Ratings read mainnet; the backup registry is a devnet (or testnet) prototype.
import { DEFAULT_REGISTRY_PROGRAM_ID } from "@q-grade/core";

export type Cluster = "devnet" | "testnet";
export const CLUSTER: Cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER?.trim() === "testnet" ? "testnet" : "devnet";
export const REGISTRY_RPC_URL =
  process.env.NEXT_PUBLIC_DEVNET_RPC_URL?.trim() || (CLUSTER === "testnet" ? "https://api.testnet.solana.com" : "https://api.devnet.solana.com");
export const REGISTRY_PROGRAM_ID = process.env.NEXT_PUBLIC_REGISTRY_PROGRAM_ID?.trim() || DEFAULT_REGISTRY_PROGRAM_ID;
export const clusterExplorer = (kind: "address" | "tx", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=${CLUSTER}`;
export const PROTOTYPE_LABEL = `${CLUSTER} prototype — not the official Solana program`;
