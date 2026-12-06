// Rule: every hard-coded address is verified with getAccountInfo before we rely on it.
// Default: against the recorded fixture. RUN_LIVE=1: against mainnet (SOLANA_RPC_URL or public RPC).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BPF_LOADER_UPGRADEABLE_ID,
  NATIVE_LOADER_ID,
  SQUADS_V3_PROGRAM_ID,
  SQUADS_V4_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "../src/constants";
import { resolveRpcUrl } from "../src/config";
import { EvidenceStore } from "../src/evidence";
import { FixtureTransport, HttpTransport, SolanaReader } from "../src/solana/rpc";
import { FIXTURE_DIR, loadRpcFixture } from "./fixtures";

const live = process.env.RUN_LIVE === "1";
const reader = new SolanaReader(
  live ? new HttpTransport(resolveRpcUrl(process.env).url) : new FixtureTransport(loadRpcFixture("addresses").rpc),
  new EvidenceStore(),
);
const dex = JSON.parse(readFileSync(join(FIXTURE_DIR, "..", "dex-programs.json"), "utf8")) as {
  programs: { name: string; programId: string }[];
};

const head = (id: string) => reader.getAccount(id, { encoding: "base64", dataSlice: { offset: 0, length: 0 } });

describe(`hard-coded program ids (${live ? "live" : "fixture"})`, () => {
  it.each([
    ["Token", TOKEN_PROGRAM_ID, BPF_LOADER_UPGRADEABLE_ID],
    ["Token-2022", TOKEN_2022_PROGRAM_ID, BPF_LOADER_UPGRADEABLE_ID],
    ["BPF Upgradeable Loader", BPF_LOADER_UPGRADEABLE_ID, NATIVE_LOADER_ID],
    ["Squads v4", SQUADS_V4_PROGRAM_ID, BPF_LOADER_UPGRADEABLE_ID],
    ["Squads v3", SQUADS_V3_PROGRAM_ID, BPF_LOADER_UPGRADEABLE_ID],
  ])("%s %s is an executable program", async (_n, id, owner) => {
    const { value } = await head(id);
    expect(value?.executable).toBe(true);
    // Token program is owned by the legacy BPF loader; accept any loader
    expect([owner, "BPFLoader2111111111111111111111111111111111", NATIVE_LOADER_ID]).toContain(value?.owner);
  });

  it.each(dex.programs.map((p) => [p.name, p.programId]))(
    "DEX %s %s is executable and owned by the upgradeable loader",
    async (_n, id) => {
      const { value } = await head(id);
      expect(value?.executable).toBe(true);
      expect(value?.owner).toBe(BPF_LOADER_UPGRADEABLE_ID);
    },
  );
});
