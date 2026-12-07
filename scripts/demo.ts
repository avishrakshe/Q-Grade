// pnpm demo — B → A → AA on devnet, rated by the same engine that rates mainnet.
//   B : a fresh SPL mint whose mint authority is one key
//   A : mint authority moved to a 3-of-5 Squads v4 vault (KtC 3, no time lock)
//   AA: the multisig adds a time lock (config transaction) and 3 members register PQ backups in the registry
// Everything here is devnet (or testnet via NEXT_PUBLIC_SOLANA_CLUSTER). Demo member keys and PQ secret keys are
// throwaway and discarded; only addresses, signatures and grades are written to data/demo/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AuthorityType, createMint, setAuthority } from "@solana/spl-token";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import * as multisig from "@sqds/multisig";
import {
  DEFAULT_REGISTRY_PROGRAM_ID,
  EvidenceStore,
  HttpTransport,
  SCHEME,
  SolanaReader,
  loadDevnetRegistry,
  rateToken,
  registerIx,
  type AssetRating,
} from "@q-grade/core";
import { commitmentOf, generateBackupKeys, selfTest } from "@q-grade/core/pq";
import { loadRepoEnv } from "@q-grade/core/node";

const root = loadRepoEnv();
const cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "testnet" ? "testnet" : "devnet";
const rpcUrl = process.env.DEVNET_RPC_URL || `https://api.${cluster}.solana.com`;
const programId = process.env.NEXT_PUBLIC_REGISTRY_PROGRAM_ID || DEFAULT_REGISTRY_PROGRAM_ID;
const conn = new Connection(rpcUrl, "confirmed");
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const ex = (kind: "address" | "tx", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=${cluster}`;
const log = (s: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

// ---------- payer (repo-local, gitignored) ----------
const keyDir = join(root, ".keys");
const payerPath = join(keyDir, `${cluster}-payer.json`);
mkdirSync(keyDir, { recursive: true });
if (!existsSync(payerPath)) writeFileSync(payerPath, JSON.stringify([...Keypair.generate().secretKey]));
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(payerPath, "utf8")) as number[]));

async function ensureFunds(min: number) {
  let bal = await conn.getBalance(payer.publicKey);
  if (bal >= min * LAMPORTS_PER_SOL) return;
  log(`payer ${payer.publicKey.toBase58()} has ${bal / LAMPORTS_PER_SOL} SOL; requesting ${cluster} airdrop`);
  try {
    const sig = await conn.requestAirdrop(payer.publicKey, 2 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
    bal = await conn.getBalance(payer.publicKey);
  } catch (e) {
    console.error(`airdrop failed (${e instanceof Error ? e.message : e}).`);
    console.error(`Fund ${payer.publicKey.toBase58()} with ~1 ${cluster} SOL at https://faucet.solana.com and re-run.`);
    process.exit(1);
  }
  if (bal < min * LAMPORTS_PER_SOL) throw new Error(`payer still has only ${bal / LAMPORTS_PER_SOL} SOL`);
}

async function confirm(sig: string) {
  const bh = await conn.getLatestBlockhash();
  await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
  return sig;
}

async function rate(mint: string): Promise<AssetRating & { registry: string }> {
  const evidence = new EvidenceStore();
  const reader = new SolanaReader(new HttpTransport(rpcUrl, { perSecond: 4, concurrency: 2, heavyPerSecond: 2 }), evidence);
  const { registry } = await loadDevnetRegistry(reader, programId);
  const r = await rateToken({ reader, registry, now: new Date(), checkHistory: false }, mint, { usd: null, basis: null, evidenceId: null });
  return { ...r, registry: registry.name };
}

const stages: { stage: string; expected: string; grade: string; ktc: number | null; note: string; txs: string[] }[] = [];
function report(stage: string, expected: string, r: AssetRating, note: string, txs: string[]) {
  stages.push({ stage, expected, grade: r.grade, ktc: r.ktc, note, txs });
  const ok = r.grade === expected ? "✓" : "✗";
  log(`${ok} ${stage}: grade ${r.grade} (expected ${expected}), keys to compromise ${r.ktc}. ${note}`);
}

// ---------- run ----------
log(`cluster ${cluster} · registry program ${programId} (devnet prototype — not the official Solana program)`);
const prog = await conn.getAccountInfo(new PublicKey(programId));
if (!prog?.executable) {
  console.error(`Registry program ${programId} is not deployed on ${cluster}. Deploy it first (see programs/backup_registry).`);
  process.exit(1);
}
await ensureFunds(0.5);

// B — single-key mint authority
const mint = await createMint(conn, payer, payer.publicKey, null, 6);
log(`mint ${ex("address", mint.toBase58())}`);
report("B", "B", await rate(mint.toBase58()), "Mint authority is a single key.", []);

// A — move mint authority to a 3-of-5 Squads v4 vault (autonomous: no config authority)
const members = Array.from({ length: 5 }, () => Keypair.generate());
const createKey = Keypair.generate();
const [multisigPda] = multisig.getMultisigPda({ createKey: createKey.publicKey });
const [programConfigPda] = multisig.getProgramConfigPda({});
const programConfig = await multisig.accounts.ProgramConfig.fromAccountAddress(conn, programConfigPda);
const txA: string[] = [];
txA.push(
  await confirm(
    await multisig.rpc.multisigCreateV2({
      connection: conn,
      treasury: programConfig.treasury,
      createKey,
      creator: payer,
      multisigPda,
      configAuthority: null,
      threshold: 3,
      members: members.map((m) => ({ key: m.publicKey, permissions: multisig.types.Permissions.all() })),
      timeLock: 0,
      rentCollector: null,
    }),
  ),
);
const [vault] = multisig.getVaultPda({ multisigPda, index: 0 });
log(`multisig ${ex("address", multisigPda.toBase58())} · vault ${vault.toBase58()}`);
txA.push(await setAuthority(conn, payer, mint, payer, AuthorityType.MintTokens, vault));

// Approve-and-execute helper: proposal at `index`, three member approvals, then `execute`.
async function approve3(index: bigint) {
  const out: string[] = [];
  // Build the instruction directly: @sqds/multisig 2.1.4's rpc.proposalCreate drops `rentPayer`, so rent would
  // fall back to the (unfunded) member key.
  const create = multisig.instructions.proposalCreate({ multisigPda, creator: members[0]!.publicKey, rentPayer: payer.publicKey, transactionIndex: index });
  out.push(await sendAndConfirmTransaction(conn, new Transaction().add(create), [payer, members[0]!], { commitment: "confirmed" }));
  for (const m of members.slice(0, 3))
    out.push(await confirm(await multisig.rpc.proposalApprove({ connection: conn, feePayer: payer, member: m, multisigPda, transactionIndex: index })));
  return out;
}

// One vault transaction (a memo signed by the vault) so the vault is visibly controlled by this multisig onchain.
const memoIx = new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: vault, isSigner: true, isWritable: false }], data: Buffer.from("q-grade demo: vault is live") });
const { blockhash } = await conn.getLatestBlockhash();
txA.push(
  await confirm(
    await multisig.rpc.vaultTransactionCreate({
      connection: conn,
      feePayer: payer,
      multisigPda,
      transactionIndex: 1n,
      creator: members[0]!.publicKey,
      rentPayer: payer.publicKey,
      vaultIndex: 0,
      ephemeralSigners: 0,
      transactionMessage: new TransactionMessage({ payerKey: vault, recentBlockhash: blockhash, instructions: [memoIx] }),
      signers: [members[0]!],
    }),
  ),
);
txA.push(...(await approve3(1n)));
txA.push(
  await confirm(
    await multisig.rpc.vaultTransactionExecute({ connection: conn, feePayer: payer, multisigPda, transactionIndex: 1n, member: members[0]!.publicKey, signers: [members[0]!] }),
  ),
);
report("A", "A", await rate(mint.toBase58()), "Mint authority is a 3-of-5 Squads vault with no time lock and no PQ backups.", txA);

// AA — time lock via config transaction, then 3 members register PQ backups
const txAA: string[] = [];
txAA.push(
  await confirm(
    await multisig.rpc.configTransactionCreate({
      connection: conn,
      feePayer: payer,
      multisigPda,
      transactionIndex: 2n,
      creator: members[0]!.publicKey,
      rentPayer: payer.publicKey,
      actions: [{ __kind: "SetTimeLock", newTimeLock: 300 }],
      signers: [members[0]!],
    }),
  ),
);
txAA.push(...(await approve3(2n)));
txAA.push(
  await confirm(
    await multisig.rpc.configTransactionExecute({ connection: conn, feePayer: payer, multisigPda, transactionIndex: 2n, member: members[0]!, rentPayer: payer }),
  ),
);

for (const m of members.slice(0, 3)) {
  // the registry's owner pays the refundable rent deposit, so fund each member a little
  await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: m.publicKey, lamports: 0.005 * LAMPORTS_PER_SOL })), [payer]);
  const keys = generateBackupKeys([SCHEME.mlDsa44, SCHEME.falcon512]);
  if (!selfTest(keys)) throw new Error("PQ self-test failed");
  const { commitment, schemes } = commitmentOf(keys);
  keys.forEach((k) => k.secretKey.fill(0)); // demo keys are discarded
  const tx = new Transaction().add(registerIx(m.publicKey.toBase58(), commitment, schemes, programId));
  txAA.push(await sendAndConfirmTransaction(conn, tx, [m]));
}
report("AA", "AA", await rate(mint.toBase58()), "5-minute time lock, and 3 of 5 members (= threshold) have registered ML-DSA-44 + Falcon-512 backups.", txAA);

// ---------- write results (public data only) ----------
const outDir = join(root, "data", "demo");
mkdirSync(outDir, { recursive: true });
const result = {
  cluster,
  ranAt: new Date().toISOString(),
  registryProgram: programId,
  label: "devnet prototype — not the official Solana program",
  mint: mint.toBase58(),
  multisig: multisigPda.toBase58(),
  vault: vault.toBase58(),
  members: members.map((m) => m.publicKey.toBase58()),
  stages,
};
writeFileSync(join(outDir, "latest.json"), JSON.stringify(result, null, 2));
console.log("\nStage  Grade  KtC  Transactions");
for (const s of stages) console.log(`${s.stage.padEnd(6)} ${s.grade.padEnd(6)} ${String(s.ktc).padEnd(4)} ${s.txs.length}`);
console.log(`\nMint: ${ex("address", result.mint)}\nWrote data/demo/latest.json`);
if (stages.some((s) => s.grade !== s.expected)) process.exit(2);
