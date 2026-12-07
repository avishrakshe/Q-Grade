import type { Grade } from "@q-grade/core";

export function compactUsd(v: number | null | undefined, currency: "USD" | "INR" = "USD", rate = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "NR";
  const x = v * (currency === "INR" ? rate : 1);
  const sym = currency === "INR" ? "₹" : "$";
  const abs = Math.abs(x);
  if (currency === "INR") {
    if (abs >= 1e7) return `${sym}${(x / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
    if (abs >= 1e5) return `${sym}${(x / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`;
    return `${sym}${x.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  }
  if (abs >= 1e12) return `${sym}${(x / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sym}${(x / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sym}${(x / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sym}${(x / 1e3).toFixed(1)}K`;
  return `${sym}${x.toFixed(2)}`;
}

export function ktcLabel(k: number | null | undefined): string {
  if (k === null || k === undefined) return "?";
  if (k === Infinity) return "∞";
  return String(k);
}

export function short(addr: string | null | undefined, n = 4): string {
  if (!addr) return "—";
  return addr.length <= 2 * n + 1 ? addr : `${addr.slice(0, n)}…${addr.slice(-n)}`;
}

export const explorer = {
  address: (a: string, cluster?: "devnet") => `https://explorer.solana.com/address/${a}${cluster ? `?cluster=${cluster}` : ""}`,
  tx: (s: string, cluster?: "devnet") => `https://explorer.solana.com/tx/${s}${cluster ? `?cluster=${cluster}` : ""}`,
};

export type Band = "good" | "watch" | "bad" | "nr";
export function band(g: Grade): Band {
  if (g === "AAA" || g === "AA" || g === "A") return "good";
  if (g === "BBB" || g === "BB") return "watch";
  if (g === "NR") return "nr";
  return "bad";
}
/** on warm paper #f4eee3: lagoon / ochre / rose + neutral stone for NR (validated, see globals.css) */
export const BAND_COLOR: Record<Band, string> = { good: "#0081a0", watch: "#b07a12", bad: "#d4475f", nr: "#8a7d70" };
/** on the espresso instrument panel #1f1611 (validated) */
export const BAND_COLOR_DARK: Record<Band, string> = { good: "#3cae9a", watch: "#c4962f", bad: "#e85a71", nr: "#9b9082" };
export const BAND_LABEL: Record<Band, string> = { good: "multisig ≥ 3 keys or no powers", watch: "2 keys or freeze-only", bad: "a single key", nr: "not resolved" };

export const POWER_LABEL: Record<string, string> = {
  permanent_delegate: "Permanent delegate",
  upgrade: "Program upgrade",
  mint: "Mint",
  freeze: "Freeze",
};

export const KIND_LABEL: Record<string, string> = {
  none: "revoked",
  final: "immutable",
  wallet: "single key",
  spl_multisig: "SPL multisig",
  squads: "Squads multisig",
  pda: "program (PDA)",
  unknown: "unresolved",
};
