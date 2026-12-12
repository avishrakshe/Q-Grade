# Q-Grade

**Post-quantum readiness ratings for Solana assets.** For every token and DEX program, Q-Grade answers three questions:

1. **Who can move, mint, freeze or rewrite it?** (mint / freeze authority, Token-2022 permanent delegate, program upgrade authority)
2. **How many keys would an attacker need?** (*keys to compromise*, KtC, resolved through SPL multisigs, Squads v3/v4 and program-derived addresses)
3. **Do those keys have a registered post-quantum backup?**

Solana's post-quantum plan gives holders backup keys. The authority keys behind tokens and protocols are a separate problem, and that gap is what Q-Grade measures, with a grade from AAA to D, a Quantum-Adjusted Market Cap (QAMC, *a stress test, not a price*) and a chain of control you can verify link by link.

> Data provided by [CoinGecko](https://www.coingecko.com). Onchain data from Solana RPC. Ratings read **mainnet, read-only**. Everything that writes onchain (the backup registry, registrations, the demo) runs on **devnet** — the registry is a *devnet prototype, not the official Solana program*.

## What's in it

| Part | Where | What it does |
|---|---|---|
| Rating engine | `packages/core` | CoinGecko Pro client, Solana resolvers (mints, Token-2022 extensions, upgradeable loader, SPL multisig, Squads v3/v4, PDA signer inference, 30-day authority history), grading, QAMC, wallet check, evidence store |
| Scanner | `packages/scanner` | Builds the universe from CoinGecko (stablecoins, xStocks, onchain pools by volume, DEX programs), rates it, writes `data/snapshots/*.json` + an evidence file |
| Exposure report | `packages/core/src/report.ts` | Seven factors per token (authority, value at risk, holder keys, concentration, migration path, PQ backup, liquidity), each with its raw value and evidence ids; tested on recorded responses for wSOL, USDC, JUP, BONK and a fresh pool |
| Web app | `apps/web` | Next.js 16: overview, asset pages with exposure report + chain of control, new launches graded live, sectors by CoinGecko category, weekly readiness report, DEXs, treasuries, wallet check, method, evidence viewer, share images, embeds, Blinks |
| Public API | `apps/web/app/api/v1` | `GET /api/v1/report/<mint>`, `GET /api/v1/wallet/<address>` (CORS, JSON). Used by the Q-Shield mobile app so no API key ships in an APK |
| Backup registry | `programs/backup_registry` | Anchor 1.0 program on devnet: `register` / `update` / `close` a 32-byte commitment to post-quantum public keys at PDA `["backup", owner]` |
| PQ keys | `packages/core/src/pq.ts` | Falcon-512, ML-DSA-44 (FIPS 204), SLH-DSA-SHA2-128s (FIPS 205) via `@noble/post-quantum`, generated in the browser; AES-256-GCM encrypted backup file |
| Demo | `scripts/demo.ts` | B → A → AA on devnet with the same engine |

## Grades

The worst power wins.

| Grade | Meaning |
|---|---|
| AAA | No powers, or every authority revoked / program immutable |
| AA | Multisig needing ≥ 3 keys **and** a time lock **and** ≥ M members with a PQ backup |
| A | Multisig needing ≥ 3 keys |
| BBB | Multisig needing 2 keys |
| BB | A single key holds freeze only |
| B | A single key holds mint |
| C | A single key holds program upgrade or a permanent delegate |
| D | As C, and that authority changed in the last 30 days |
| NR | Part of the chain could not be resolved — never guessed |

Weights: permanent delegate 1.0, upgrade 1.0, mint 0.6, freeze 0.4. `QAMC = exposed value × Π(1 − w·u)`, with u = 1 for a power without a PQ backup.

**Exposed value** is CoinGecko's market cap, except when it counts other chains (e.g. USDC): then Solana supply × price. Without a market cap, FDV is used and labelled — unless it is more than 1000× the token's onchain liquidity, in which case it is reported as unknown.

## How the CoinGecko API is used

All calls go through a server-side client (`packages/core/src/cg`) with the Pro key header, a response cache and an evidence record per response. The key is never sent to the browser.

| Endpoint | Used for |
|---|---|
| `/onchain/pools/megafilter` | the long-tail universe (pools by 24h volume) and `/launches` (newest pools, `pool_created_at_desc`) |
| `/onchain/networks/solana/tokens/{addr}/info` | token security: CoinGecko's mint/freeze authority flags (cross-checked against RPC), GeckoTerminal score, holder count, top-10 share, honeypot flag, categories |
| `/onchain/networks/solana/tokens/{addr}/top_holders` | top 40 holders, split into keypair (on-curve) vs program-owned (off-curve) addresses |
| `/onchain/networks/solana/tokens/{addr}/pools` | liquidity context on every token page |
| `/onchain/networks/solana/tokens/multi/{addrs}` | names, logos, market caps for live-graded tokens and wallet holdings |
| `/onchain/simple/networks/solana/token_price/{addrs}` | wallet holding prices |
| `/coins/markets` (incl. `category=`) | prices, 7-day sparklines, and sector membership (stablecoins, Solana memes, DeFi, liquid staking, RWA, tokenized stocks, AI, DePIN) |
| `/coins/categories`, `/coins/list?include_platform=true`, `/coins/{id}` | building the universe and mapping coins to Solana mints |
| `/coins/{id}/market_chart` | price history on asset pages |
| `/companies/public_treasury/solana` | treasuries page |
| `/simple/price` | USD→INR rate for the currency switch |
| `/onchain/categories`, `/onchain/categories/{id}/pools` | onchain category pools while building the universe |

Attribution ("Data provided by CoinGecko") appears on every page and in every API response that shows CoinGecko data.

## How Solana is used

Mainnet RPC (read-only): mint accounts and Token-2022 extensions, BPF upgradeable loader program data, SPL multisig and Squads v3/v4 accounts, signatures and transactions (30-day authority history, PDA signer inference), wallet token accounts. Devnet: the Anchor backup registry (`register` / `update` / `close`), written from the browser (injected wallet) and from the Q-Shield app (Mobile Wallet Adapter). Holder keys are classified with the Ed25519 on-curve test (`PublicKey.isOnCurve`).

## No invented numbers

Every figure comes from a CoinGecko or Solana RPC response recorded with an evidence id (source, request, time, slot, sha256 of the body). Click the small **i** next to a number to see it. Anything unresolved shows `NR`.

## Run it

Requirements: Node ≥ 20.12, pnpm 11. Put your CoinGecko key in `.env` (copy `.env.example`); it is only read server-side.

```bash
pnpm install
pnpm test                 # unit + recorded-fixture tests (no network)
pnpm test:live            # same, against live RPC
pnpm grade <mint>         # rate one asset from the terminal
pnpm scan --target 450    # build data/snapshots/latest.json (public RPC: slow; set SOLANA_RPC_URL for speed)
pnpm --filter @q-grade/web dev
```

### Registry (devnet)

Built with Anchor 1.0 (tests run in LiteSVM):

```bash
cd programs/backup_registry
anchor build && cargo test -p backup_registry
# devnet/testnet only accept new deploys in SBPF v3 (SIMD-0500): rebuild for v3 and deploy with Solana CLI ≥ 4.3
cargo-build-sbf --arch v3 --tools-version v1.57
solana program deploy target/deploy/backup_registry.so --program-id target/deploy/backup_registry-keypair.json \
  -k ../../.keys/devnet-payer.json --url devnet
```

Deployed: [`FBvWi26i3TLjrXRkKGHknSNFGCwhAbZ82GR41hSMZYud`](https://explorer.solana.com/address/FBvWi26i3TLjrXRkKGHknSNFGCwhAbZ82GR41hSMZYud?cluster=devnet) on devnet. Its upgrade authority is a single throwaway devnet key, so by Q-Grade's own rules it would grade as single-key: it is a prototype.

Set `NEXT_PUBLIC_REGISTRY_PROGRAM_ID` if you deploy under a different id. `NEXT_PUBLIC_SOLANA_CLUSTER=testnet` switches registry, demo and explorer links to testnet.

### Demo

```bash
pnpm demo
```

Creates a devnet mint (single-key mint authority → **B**), hands the authority to a 3-of-5 Squads v4 vault (**A**), then adds a time lock through a Squads config transaction and registers ML-DSA-44 + Falcon-512 backups for three members (**AA**). It rates the mint after each step and writes `data/demo/latest.json`.

### Blinks

`/actions.json` maps `/asset/<mint>` to `/api/actions/grade/<mint>`, so pasting an asset link into a Blink-aware client shows its grade card. `/api/actions/grade` takes any mint as input.

## Limits

- Custodial and MPC keys look like a single key onchain.
- PDA signers are inferred from the account owner or recent transactions, and labelled *inferred*.
- If a busy mint's 30-day history is not fully covered, a change is reported as unknown, not "none".
- Falcon keys use a Round-3 implementation, which may change when FN-DSA (FIPS 206) is final.
- The registry is a devnet prototype, not the official Solana program.

Ratings describe who controls an asset onchain. They are not investment advice.
