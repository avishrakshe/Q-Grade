"use client";

import { useState } from "react";

const ALLOWED = new Set(["coin-images.coingecko.com", "assets.coingecko.com", "assets.geckoterminal.com"]);

function safe(src: string | null | undefined): string | null {
  if (!src) return null;
  try {
    const u = new URL(src);
    return u.protocol === "https:" && ALLOWED.has(u.host) && !u.pathname.endsWith("missing.png") ? src : null;
  } catch {
    return null;
  }
}

/** Logo from CoinGecko / GeckoTerminal image URLs (from the cached API response); initials if none or broken. */
export function TokenLogo({ src, symbol, size = 28, className = "" }: { src?: string | null; symbol?: string | null; size?: number; className?: string }) {
  const url = safe(src);
  const [broken, setBroken] = useState(false);
  const label = (symbol ?? "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  const box = { width: size, height: size };
  if (!url || broken)
    return (
      <span
        className={`inline-grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2b241e] to-[#1e1915] font-semibold text-muted ring-1 ring-white/10 ${className}`}
        style={{ ...box, fontSize: size * 0.36 }}
        aria-hidden
      >
        {label}
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote CoinGecko logos, shown as-is
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`shrink-0 rounded-full bg-[#1e1915] object-cover ring-1 ring-white/10 ${className}`}
      style={box}
    />
  );
}
