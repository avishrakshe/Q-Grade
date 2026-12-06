// Post-quantum backup keys: generated in the browser, never sent anywhere.
// Import via "@q-grade/core/pq" so the main bundle doesn't pull in the PQ code.
import { falcon512 } from "@noble/post-quantum/falcon.js";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { computeCommitment, SCHEME, type SchemeId } from "./registry/client";

export const SCHEME_INFO: Record<SchemeId, { name: string; standard: string; note?: string }> = {
  [SCHEME.falcon512]: {
    name: "Falcon-512",
    standard: "FN-DSA (FIPS 206, draft)",
    note: "Implementation follows Falcon Round 3; may change when FIPS 206 is final.",
  },
  [SCHEME.mlDsa44]: { name: "ML-DSA-44", standard: "FIPS 204" },
  [SCHEME.slhDsa128s]: { name: "SLH-DSA-SHA2-128s", standard: "FIPS 205" },
};

const IMPL = {
  [SCHEME.falcon512]: falcon512,
  [SCHEME.mlDsa44]: ml_dsa44,
  [SCHEME.slhDsa128s]: slh_dsa_sha2_128s,
} as const;

export interface PqKey {
  scheme: SchemeId;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export function generateBackupKeys(schemes: SchemeId[]): PqKey[] {
  return schemes.map((scheme) => ({ scheme, ...IMPL[scheme].keygen() }));
}

/** Prove the keys work: sign and verify a message with each. */
export function selfTest(keys: PqKey[], message = new TextEncoder().encode("q-grade backup self-test")): boolean {
  return keys.every((k) => IMPL[k.scheme].verify(IMPL[k.scheme].sign(message, k.secretKey), message, k.publicKey));
}

export function commitmentOf(keys: Pick<PqKey, "scheme" | "publicKey">[]) {
  return computeCommitment(keys.map((k) => ({ scheme: k.scheme, publicKey: k.publicKey })));
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function chunkedB64(u: Uint8Array): string {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface EncryptedBackup {
  format: "q-grade-pq-backup/1";
  owner: string;
  createdAt: string;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  /** public part in clear so the commitment can be re-derived without the passphrase */
  publicKeys: { scheme: number; publicKey: string }[];
  commitment: string;
  ciphertext: string;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as Uint8Array<ArrayBuffer>, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** AES-256-GCM (WebCrypto) with a PBKDF2-SHA256 key from the passphrase. */
export async function encryptBackup(owner: string, keys: PqKey[], passphrase: string, iterations = 600_000): Promise<EncryptedBackup> {
  if (passphrase.length < 12) throw new Error("passphrase must be at least 12 characters");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = new TextEncoder().encode(
    JSON.stringify(keys.map((k) => ({ scheme: k.scheme, publicKey: chunkedB64(k.publicKey), secretKey: chunkedB64(k.secretKey) }))),
  );
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as Uint8Array<ArrayBuffer> }, key, plain as Uint8Array<ArrayBuffer>));
  const { commitment } = commitmentOf(keys);
  return {
    format: "q-grade-pq-backup/1",
    owner,
    createdAt: new Date().toISOString(),
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: b64(salt) },
    cipher: { name: "AES-GCM", iv: b64(iv) },
    publicKeys: keys.map((k) => ({ scheme: k.scheme, publicKey: chunkedB64(k.publicKey) })),
    commitment: Array.from(commitment, (x) => x.toString(16).padStart(2, "0")).join(""),
    ciphertext: chunkedB64(ct),
  };
}

export async function decryptBackup(file: EncryptedBackup, passphrase: string): Promise<PqKey[]> {
  const key = await deriveKey(passphrase, unb64(file.kdf.salt), file.kdf.iterations);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(file.cipher.iv) as Uint8Array<ArrayBuffer> }, key, unb64(file.ciphertext) as Uint8Array<ArrayBuffer>);
  const arr = JSON.parse(new TextDecoder().decode(plain)) as { scheme: SchemeId; publicKey: string; secretKey: string }[];
  return arr.map((k) => ({ scheme: k.scheme, publicKey: unb64(k.publicKey), secretKey: unb64(k.secretKey) }));
}
