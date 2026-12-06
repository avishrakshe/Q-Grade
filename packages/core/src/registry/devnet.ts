// Client for the Q-Grade backup registry (Anchor program, DEVNET PROTOTYPE — not the official Solana program).
// Isomorphic: used by the web app (browser tx building) and the scanner (reading registrations).
import { sha256 } from "@noble/hashes/sha2.js";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";
import { b64ToBytes, type SolanaReader } from "../solana/rpc";
import type { EvidenceId } from "../types";
import type { RegistrySource } from "./client";

export const DEFAULT_REGISTRY_PROGRAM_ID = "FBvWi26i3TLjrXRkKGHknSNFGCwhAbZ82GR41hSMZYud";
export const BACKUP_ACCOUNT_SIZE = 8 + 32 + 32 + 1 + 8 + 8 + 1; // 90

const te = new TextEncoder();
/** Anchor discriminators: sha256("global:<ix>")[..8], sha256("account:<Name>")[..8] */
export const ixDiscriminator = (name: string) => sha256(te.encode(`global:${name}`)).slice(0, 8);
export const BACKUP_KEYS_DISCRIMINATOR = sha256(te.encode("account:BackupKeys")).slice(0, 8);

export function backupPda(owner: string, programId = DEFAULT_REGISTRY_PROGRAM_ID): string {
  return PublicKey.findProgramAddressSync([te.encode("backup"), new PublicKey(owner).toBytes()], new PublicKey(programId))[0].toBase58();
}

function data(name: string, commitment?: Uint8Array, schemes?: number): Buffer {
  const parts: Uint8Array[] = [ixDiscriminator(name)];
  if (commitment) {
    if (commitment.length !== 32) throw new Error("commitment must be 32 bytes");
    parts.push(commitment, Uint8Array.of(schemes ?? 0));
  }
  return Buffer.concat(parts.map((p) => Buffer.from(p)));
}

export function registerIx(owner: string, commitment: Uint8Array, schemes: number, programId = DEFAULT_REGISTRY_PROGRAM_ID) {
  const o = new PublicKey(owner);
  return new TransactionInstruction({
    programId: new PublicKey(programId),
    keys: [
      { pubkey: o, isSigner: true, isWritable: true },
      { pubkey: new PublicKey(backupPda(owner, programId)), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: data("register", commitment, schemes),
  });
}

export function updateIx(owner: string, commitment: Uint8Array, schemes: number, programId = DEFAULT_REGISTRY_PROGRAM_ID) {
  return new TransactionInstruction({
    programId: new PublicKey(programId),
    keys: [
      { pubkey: new PublicKey(owner), isSigner: true, isWritable: false },
      { pubkey: new PublicKey(backupPda(owner, programId)), isSigner: false, isWritable: true },
    ],
    data: data("update", commitment, schemes),
  });
}

export function closeIx(owner: string, programId = DEFAULT_REGISTRY_PROGRAM_ID) {
  return new TransactionInstruction({
    programId: new PublicKey(programId),
    keys: [
      { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
      { pubkey: new PublicKey(backupPda(owner, programId)), isSigner: false, isWritable: true },
    ],
    data: data("close"),
  });
}

export interface BackupRecord {
  address: string;
  owner: string;
  commitment: string; // hex
  schemes: number;
  createdAt: number;
  updatedAt: number;
}

export function decodeBackup(address: string, b: Uint8Array): BackupRecord | null {
  if (b.length < BACKUP_ACCOUNT_SIZE) return null;
  for (let i = 0; i < 8; i++) if (b[i] !== BACKUP_KEYS_DISCRIMINATOR[i]) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return {
    address,
    owner: bs58.encode(b.slice(8, 40)),
    commitment: Buffer.from(b.slice(40, 72)).toString("hex"),
    schemes: b[72]!,
    createdAt: Number(dv.getBigInt64(73, true)),
    updatedAt: Number(dv.getBigInt64(81, true)),
  };
}

/** Every BackupKeys account in the registry (getProgramAccounts, filtered by discriminator + size). */
export async function readRegistry(
  reader: SolanaReader,
  programId = DEFAULT_REGISTRY_PROGRAM_ID,
): Promise<{ records: BackupRecord[]; evidenceId: EvidenceId }> {
  const r = await reader.getProgramAccounts(programId, [
    { dataSize: BACKUP_ACCOUNT_SIZE },
    { memcmp: { offset: 0, bytes: bs58.encode(BACKUP_KEYS_DISCRIMINATOR) } },
  ]);
  const records = r.accounts.flatMap((a) => {
    const d = decodeBackup(a.pubkey, b64ToBytes(a.data));
    return d ? [d] : [];
  });
  return { records, evidenceId: r.evidenceId };
}

/**
 * Load every registration from the devnet (or testnet) registry. Returns an empty registry, labelled, when the
 * program is not deployed on that cluster — protection is never assumed.
 */
export async function loadDevnetRegistry(
  reader: SolanaReader,
  programId = DEFAULT_REGISTRY_PROGRAM_ID,
): Promise<{ registry: DevnetRegistry; deployed: boolean; evidence: EvidenceId[] }> {
  const prog = await reader.getAccount(programId, { encoding: "base64", dataSlice: { offset: 0, length: 0 } });
  if (!prog.value?.executable) return { registry: new DevnetRegistry([], programId, "not deployed"), deployed: false, evidence: [prog.evidenceId] };
  const { records, evidenceId } = await readRegistry(reader, programId);
  return { registry: new DevnetRegistry(records, programId), deployed: true, evidence: [prog.evidenceId, evidenceId] };
}

/** RegistrySource backed by the devnet registry: a key is protected if it has a BackupKeys record. */
export class DevnetRegistry implements RegistrySource {
  readonly name: string;
  private owners: Set<string>;
  constructor(
    readonly records: BackupRecord[],
    programId = DEFAULT_REGISTRY_PROGRAM_ID,
    status?: string,
  ) {
    this.owners = new Set(records.filter((r) => r.schemes !== 0).map((r) => r.owner));
    this.name = `devnet-prototype:${programId}${status ? ` (${status})` : ` (${records.length} registrations)`}`;
  }
  isRegistered(pubkey: string): boolean {
    return this.owners.has(pubkey);
  }
}
