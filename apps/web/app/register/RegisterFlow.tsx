"use client";
import { useState } from "react";
import { Connection, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { SCHEME, backupPda, closeIx, decodeBackup, registerIx, updateIx, type BackupRecord, type SchemeId } from "@q-grade/core";
import { CLUSTER, REGISTRY_PROGRAM_ID, REGISTRY_RPC_URL, clusterExplorer } from "@/lib/cluster";

// Injected wallet (Phantom, Solflare, Backpack…). Must be switched to the same cluster.
interface InjectedWallet {
  publicKey: PublicKey | null;
  connect(): Promise<{ publicKey: PublicKey }>;
  signTransaction(tx: Transaction): Promise<Transaction>;
}
function findWallet(): InjectedWallet | null {
  const w = window as unknown as { phantom?: { solana?: InjectedWallet }; solflare?: InjectedWallet; backpack?: InjectedWallet; solana?: InjectedWallet };
  return w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana ?? null;
}

const OPTIONS: { id: SchemeId; label: string; note: string }[] = [
  { id: SCHEME.mlDsa44, label: "ML-DSA-44", note: "FIPS 204 · pk 1312 B" },
  { id: SCHEME.falcon512, label: "Falcon-512", note: "FN-DSA draft (Round 3 impl.) · pk 897 B" },
  { id: SCHEME.slhDsa128s, label: "SLH-DSA-SHA2-128s", note: "FIPS 205 · hash-based · slow keygen" },
];

type Step = "idle" | "generating" | "ready" | "sending" | "done";
const hex = (u: Uint8Array) => Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");

export function RegisterFlow() {
  const [owner, setOwner] = useState<string | null>(null);
  const [existing, setExisting] = useState<BackupRecord | null | undefined>(undefined);
  const [schemes, setSchemes] = useState<SchemeId[]>([SCHEME.mlDsa44, SCHEME.falcon512]);
  const [pass, setPass] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [gen, setGen] = useState<{ commitment: Uint8Array; mask: number; selfTest: boolean; downloaded: boolean } | null>(null);
  const [sig, setSig] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const conn = () => new Connection(REGISTRY_RPC_URL, "confirmed");

  async function connect() {
    setErr(null);
    const w = findWallet();
    if (!w) return setErr("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack and switch it to " + CLUSTER + ".");
    try {
      const { publicKey } = await w.connect();
      const o = publicKey.toBase58();
      setOwner(o);
      await refresh(o);
    } catch (e) {
      setErr(String(e));
    }
  }

  async function refresh(o: string) {
    const acc = await conn().getAccountInfo(new PublicKey(backupPda(o, REGISTRY_PROGRAM_ID)));
    setExisting(acc ? decodeBackup(backupPda(o, REGISTRY_PROGRAM_ID), new Uint8Array(acc.data)) : null);
  }

  async function generate() {
    if (!owner) return;
    setErr(null);
    setStep("generating");
    try {
      // PQ code is loaded only on this page
      const pq = await import("@q-grade/core/pq");
      await new Promise((r) => setTimeout(r, 30)); // let the spinner paint before heavy keygen
      const keys = pq.generateBackupKeys(schemes);
      const ok = pq.selfTest(keys);
      const file = await pq.encryptBackup(owner, keys, pass);
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `q-grade-pq-backup-${owner.slice(0, 6)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      const { commitment, schemes: mask } = pq.commitmentOf(keys);
      keys.forEach((k) => k.secretKey.fill(0)); // drop secret material from memory
      setGen({ commitment, mask, selfTest: ok, downloaded: true });
      setStep("ready");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setStep("idle");
    }
  }

  async function send(ix: TransactionInstruction) {
    if (!owner) return;
    setErr(null);
    setStep("sending");
    try {
      const w = findWallet()!;
      const c = conn();
      const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash();
      const tx = new Transaction({ feePayer: new PublicKey(owner), blockhash, lastValidBlockHeight }).add(ix);
      const signed = await w.signTransaction(tx);
      const s = await c.sendRawTransaction(signed.serialize());
      await c.confirmTransaction({ signature: s, blockhash, lastValidBlockHeight }, "confirmed");
      setSig(s);
      setStep("done");
      await refresh(owner);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setErr(/insufficient|debit an account/i.test(msg) ? `${msg} — get ${CLUSTER} SOL from https://faucet.solana.com` : msg);
      setStep(gen ? "ready" : "idle");
    }
  }

  return (
    <div className="space-y-5 text-sm">
      {/* 1. wallet */}
      <section>
        <h3 className="font-medium">1. Connect a wallet ({CLUSTER})</h3>
        {owner ? (
          <p className="mt-1 text-muted">
            Connected <span className="font-mono text-fg">{owner}</span>
            {existing && (
              <>
                {" "}
                · already registered (schemes {existing.schemes}, commitment <span className="font-mono">{existing.commitment.slice(0, 12)}…</span>,{" "}
                <a className="text-accent underline" href={clusterExplorer("address", existing.address)} target="_blank" rel="noreferrer">
                  view
                </a>
                )
              </>
            )}
            {existing === null && " · no backup registered yet"}
          </p>
        ) : (
          <button onClick={connect} className="mt-2 rounded-full bg-accent px-5 py-2.5 font-medium text-cream shadow-[0_10px_24px_-12px_#c8551f] transition-transform hover:-translate-y-0.5">
            Connect wallet
          </button>
        )}
      </section>

      {/* 2. generate */}
      <section className={owner ? "" : "opacity-40"}>
        <h3 className="font-medium">2. Generate keys in this browser</h3>
        <div className="mt-2 space-y-1">
          {OPTIONS.map((o) => (
            <label key={o.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!owner || step === "generating"}
                checked={schemes.includes(o.id)}
                onChange={(e) => setSchemes((s) => (e.target.checked ? [...s, o.id] : s.filter((x) => x !== o.id)))}
              />
              <span>{o.label}</span>
              <span className="text-xs text-muted">{o.note}</span>
            </label>
          ))}
        </div>
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          disabled={!owner}
          placeholder="Passphrase for the encrypted backup file (min 12 characters)"
          aria-label="Backup passphrase"
          className="mt-3 w-full rounded-full border border-line bg-panel px-4 py-2.5 outline-none focus:border-accent"
        />
        <button
          onClick={generate}
          disabled={!owner || !schemes.length || pass.length < 12 || step === "generating"}
          className="mt-2 rounded-md border border-line px-4 py-2 hover:border-accent disabled:opacity-40"
        >
          {step === "generating" ? "Generating…" : "Generate and download encrypted backup"}
        </button>
        {gen && (
          <p className="mt-2 text-muted">
            Self-test (sign + verify): <span className={gen.selfTest ? "text-good" : "text-bad"}>{gen.selfTest ? "passed" : "FAILED"}</span> · file
            downloaded (AES-256-GCM, PBKDF2 600k) · commitment <span className="font-mono text-fg">{hex(gen.commitment).slice(0, 16)}…</span>
          </p>
        )}
      </section>

      {/* 3. register */}
      <section className={gen ? "" : "opacity-40"}>
        <h3 className="font-medium">3. Record the commitment onchain</h3>
        <div className="mt-2 flex flex-wrap gap-2">
          {!existing ? (
            <button
              disabled={!gen || step === "sending"}
              onClick={() => gen && owner && send(registerIx(owner, gen.commitment, gen.mask, REGISTRY_PROGRAM_ID))}
              className="rounded-full bg-accent px-5 py-2.5 font-medium text-cream shadow-[0_10px_24px_-12px_#c8551f] transition-transform hover:-translate-y-0.5 disabled:opacity-40"
            >
              {step === "sending" ? "Waiting for wallet…" : "Register"}
            </button>
          ) : (
            <button
              disabled={!gen || step === "sending"}
              onClick={() => gen && owner && send(updateIx(owner, gen.commitment, gen.mask, REGISTRY_PROGRAM_ID))}
              className="rounded-full bg-accent px-5 py-2.5 font-medium text-cream shadow-[0_10px_24px_-12px_#c8551f] transition-transform hover:-translate-y-0.5 disabled:opacity-40"
            >
              Rotate (update commitment)
            </button>
          )}
          {existing && owner && (
            <button disabled={step === "sending"} onClick={() => send(closeIx(owner, REGISTRY_PROGRAM_ID))} className="rounded-md border border-line px-4 py-2 hover:border-bad">
              Close and refund deposit
            </button>
          )}
        </div>
        {sig && (
          <p className="mt-2">
            Confirmed:{" "}
            <a className="font-mono text-accent underline" href={clusterExplorer("tx", sig)} target="_blank" rel="noreferrer">
              {sig.slice(0, 20)}…
            </a>
          </p>
        )}
      </section>
      {err && <p className="text-bad">{err}</p>}
    </div>
  );
}
