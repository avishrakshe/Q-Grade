// Mints recorded for the Quantum Exposure Report tests. A fifth case, "fresh-pool", is picked at record time
// from CoinGecko's megafilter (newest Solana pool) and stored with its mint in data/fixtures/report/fresh-pool.json.
export interface ReportCase {
  name: string;
  mint: string;
  note: string;
}

export const REPORT_CASES: ReportCase[] = [
  { name: "wsol", mint: "So11111111111111111111111111111111111111112", note: "wrapped SOL: native mint, no authorities" },
  { name: "usdc", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", note: "stablecoin, mint + freeze held by SPL multisigs" },
  { name: "jup", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", note: "governance token, authorities revoked, concentrated holders" },
  { name: "bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", note: "memecoin, authorities revoked" },
];
