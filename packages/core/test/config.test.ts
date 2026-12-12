import { describe, expect, it, vi } from "vitest";
import { resolveRpcUrl } from "../src/config";
import { PUBLIC_MAINNET_RPC } from "../src/constants";

describe("resolveRpcUrl", () => {
  it("uses a valid private URL", () => {
    expect(resolveRpcUrl({ SOLANA_RPC_URL: " https://rpc.example.com/?k=1 \n" })).toEqual({ url: "https://rpc.example.com/?k=1", isPublic: false });
  });

  it("falls back to the public RPC when unset, a placeholder, or not a URL", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const v of [undefined, "", "https://x/?api-key=YOUR_KEY", "False", "﻿False"])
      expect(resolveRpcUrl({ SOLANA_RPC_URL: v })).toEqual({ url: PUBLIC_MAINNET_RPC, isPublic: true });
    expect(resolveRpcUrl({ SOLANA_RPC_URL: "﻿https://rpc.example.com" }).url).toBe("https://rpc.example.com");
    warn.mockRestore();
  });
});
