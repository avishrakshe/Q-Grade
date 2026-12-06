// Hard-coded program IDs. Each one is checked against mainnet with getAccountInfo
// in test/addresses.test.ts (fixture-backed; `RUN_LIVE=1` re-checks live).

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const BPF_LOADER_UPGRADEABLE_ID = "BPFLoaderUpgradeab1e11111111111111111111111";
export const BPF_LOADER_2_ID = "BPFLoader2111111111111111111111111111111111";
export const BPF_LOADER_1_ID = "BPFLoader1111111111111111111111111111111111";
export const LOADER_V4_ID = "LoaderV411111111111111111111111111111111111";
export const NATIVE_LOADER_ID = "NativeLoader1111111111111111111111111111111";
export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
export const SQUADS_V4_PROGRAM_ID = "SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf";
export const SQUADS_V3_PROGRAM_ID = "SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu";
export const COMPUTE_BUDGET_PROGRAM_ID = "ComputeBudget111111111111111111111111111111";
export const ASSOCIATED_TOKEN_PROGRAM_ID = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

export const TOKEN_PROGRAMS = new Set([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]);
export const LOADERS = new Set([BPF_LOADER_UPGRADEABLE_ID, BPF_LOADER_2_ID, BPF_LOADER_1_ID, LOADER_V4_ID]);

/** Programs that are plumbing, never "the program that signs for a PDA". */
export const INFRA_PROGRAMS = new Set([
  SYSTEM_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  COMPUTE_BUDGET_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  BPF_LOADER_UPGRADEABLE_ID,
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
  "Sysvar1nstructions1111111111111111111111111",
]);

export const PUBLIC_MAINNET_RPC = "https://api.mainnet-beta.solana.com";
export const PQ_DEADLINE_ISO = "2027-03-31T00:00:00Z";
