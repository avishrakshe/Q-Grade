"use client";

import { useState } from "react";

/**
 * Shares an asset page as a Blink. The page URL itself is the Blink: /actions.json maps
 * /asset/<mint> to /api/actions/grade/<mint>, so Blink-aware wallets and clients unfurl it
 * into the grade card. (No third-party viewer: dial.to, the old fallback, is offline.)
 */
export function ShareBlink({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  }

  const post = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={copy} className="btn-ghost" title={url}>
        {copied === "ok" ? "Blink link copied" : copied === "failed" ? "Copy failed" : "Copy Blink link"}
      </button>
      <a href={post} target="_blank" rel="noreferrer" className="btn-ghost">
        Post on X
      </a>
    </div>
  );
}
