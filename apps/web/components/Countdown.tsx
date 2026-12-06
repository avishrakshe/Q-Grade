"use client";
import { useSyncExternalStore } from "react";

// one-second clock; the server snapshot is null so SSR and hydration render a placeholder
const subscribe = (cb: () => void) => {
  const t = setInterval(cb, 1000);
  return () => clearInterval(t);
};
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Countdown to the Solana post-quantum target date. */
export function Countdown({ deadline }: { deadline: string }) {
  const now = useSyncExternalStore(subscribe, nowSeconds, () => null);
  if (now === null) return <span className="font-mono tabular-nums">— days</span>;
  const s = Math.max(0, Math.floor(new Date(deadline).getTime() / 1000) - now);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return (
    <span className="font-mono tabular-nums">
      {d}d {String(h).padStart(2, "0")}h {String(m).padStart(2, "0")}m {String(sec).padStart(2, "0")}s
    </span>
  );
}
