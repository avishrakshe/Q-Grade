import { describe, expect, it } from "vitest";
import { commitmentOf, decryptBackup, encryptBackup, generateBackupKeys, selfTest } from "../src/pq";
import { SCHEME } from "../src/registry/client";
import {
  BACKUP_ACCOUNT_SIZE,
  BACKUP_KEYS_DISCRIMINATOR,
  DevnetRegistry,
  backupPda,
  decodeBackup,
  ixDiscriminator,
  registerIx,
} from "../src/registry/devnet";

describe("post-quantum backup keys", () => {
  it("generates working ML-DSA-44 and Falcon-512 keys and a stable commitment", () => {
    const keys = generateBackupKeys([SCHEME.mlDsa44, SCHEME.falcon512]);
    expect(keys.map((k) => k.publicKey.length)).toEqual([1312, 897]); // FIPS 204 / Falcon-512 sizes
    expect(selfTest(keys)).toBe(true);
    const a = commitmentOf(keys);
    const b = commitmentOf([...keys].reverse());
    expect(a.commitment).toEqual(b.commitment);
    expect(a.schemes).toBe(SCHEME.mlDsa44 | SCHEME.falcon512);
  });

  it("encrypts the backup file and decrypts it with the passphrase only", async () => {
    const keys = generateBackupKeys([SCHEME.mlDsa44]);
    const file = await encryptBackup("Owner1111111111111111111111111111111111111", keys, "correct horse battery", 1000);
    // ML-DSA sk = (ρ, K, tr, s1, s2, t0); ρ is shared with the public key, so probe the secret-only part (K, tr)
    const secretOnly = Buffer.from(keys[0]!.secretKey.subarray(33, 96)).toString("base64");
    expect(JSON.stringify(file)).not.toContain(secretOnly.slice(0, 40));
    expect(file.publicKeys[0]!.publicKey.length).toBeGreaterThan(0);
    const back = await decryptBackup(file, "correct horse battery");
    expect(back[0]!.secretKey).toEqual(keys[0]!.secretKey);
    await expect(decryptBackup(file, "wrong passphrase!!")).rejects.toThrow();
  });
});

describe("devnet registry client", () => {
  it("builds the register instruction with the Anchor layout", () => {
    const owner = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
    const ix = registerIx(owner, new Uint8Array(32).fill(7), 7);
    expect(ix.data.length).toBe(8 + 32 + 1);
    expect([...ix.data.subarray(0, 8)]).toEqual([...ixDiscriminator("register")]);
    expect(ix.keys[1]!.pubkey.toBase58()).toBe(backupPda(owner));
  });

  it("decodes BackupKeys accounts and exposes owners as protected keys", () => {
    const b = new Uint8Array(BACKUP_ACCOUNT_SIZE);
    b.set(BACKUP_KEYS_DISCRIMINATOR, 0);
    const owner = new Uint8Array(32).fill(1);
    b.set(owner, 8);
    b.set(new Uint8Array(32).fill(9), 40);
    b[72] = 3;
    const rec = decodeBackup("X", b)!;
    expect(rec.schemes).toBe(3);
    expect(rec.commitment).toBe("09".repeat(32));
    const reg = new DevnetRegistry([rec]);
    expect(reg.isRegistered(rec.owner)).toBe(true);
    expect(reg.isRegistered("someone-else")).toBe(false);
    b[0] = 0;
    expect(decodeBackup("X", b)).toBeNull();
  });
});
