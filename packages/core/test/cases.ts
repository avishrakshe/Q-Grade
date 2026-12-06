// Fixture cases shared by scripts/record-fixtures.ts and the tests.
// Expectations here describe what the recorded chain data showed on the recording date;
// re-recording may legitimately change them (e.g. an authority gets revoked).

export interface FixtureCase {
  name: string;
  kind: "token" | "program";
  address: string;
  description: string;
}

export const FIXTURE_CASES: FixtureCase[] = [
  {
    name: "usdc",
    kind: "token",
    address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    description: "classic SPL stablecoin; mint authority is an SPL Token native multisig",
  },
  {
    name: "fartcoin",
    kind: "token",
    address: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
    description: "pump.fun token with mint and freeze authorities revoked",
  },
  {
    name: "pyusd",
    kind: "token",
    address: "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo",
    description: "Token-2022 mint with a permanent delegate",
  },
  {
    name: "jitosol",
    kind: "token",
    address: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
    description: "mint authority is a PDA of the stake pool program",
  },
  {
    name: "raydium-amm-v4",
    kind: "program",
    address: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
    description: "DEX program; upgrade authority is a Squads v4 vault",
  },
  {
    name: "phoenix",
    kind: "program",
    address: "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY",
    description: "DEX program; upgrade authority is a Squads v3 vault",
  },
];

/** Token mints whose CoinGecko token data is recorded for market-cap tests. */
export const CG_FIXTURE_MINTS = FIXTURE_CASES.filter((c) => c.kind === "token").map((c) => c.address);
