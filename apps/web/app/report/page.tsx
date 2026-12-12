import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { SnapshotAsset } from "@q-grade/core";
import { Countdown } from "@/components/Countdown";
import { Money } from "@/components/Currency";
import { TokenLogo } from "@/components/TokenLogo";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { history, snapshot } from "@/lib/data";
import { POWER_LABEL, compactUsd } from "@/lib/format";
import { latestLaunches } from "@/lib/launches";
import { marketsFor } from "@/lib/market";
import { appUrl } from "@/lib/rating";

export const metadata = {
  title: "Solana Quantum Readiness Report — Q-Grade",
  description: "A weekly, auto-generated data story on how much Solana token value still depends on single Ed25519 keys.",
};

const ROADMAP: { date: string; what: string; status: "done" | "target" }[] = [
  { date: "15 Sep 2026", what: "Transaction v1 goes live: transactions up to 4,096 bytes, room for post-quantum signatures.", status: "done" },
  { date: "3 Dec 2026", what: "Solana Foundation publishes the plan: a PQ Key Registry holding a 32-byte commitment to a backup key per account (small refundable deposit), and Ed25519-PoKoS for seed-derived keys.", status: "done" },
  { date: "9 Dec 2026", what: "Solana Post-Quantum Working Group announced.", status: "done" },
  { date: "Q1 2027", what: "Target: PQ Key Registry native program; Squads post-quantum (Falcon-512) smart accounts in production; SIMD-0579 Keccak syscall.", status: "target" },
  { date: "31 Mar 2027", what: "Target: PQ Key Registry on mainnet.", status: "target" },
  { date: "End of 2027", what: "Target: Quantumglow, a hash-based (Ax) upgrade to consensus signatures.", status: "target" },
];

function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t.getTime() - y.getTime()) / 86_400_000 + 1) / 7) };
}

const singleKeyPowers = (a: SnapshotAsset) => a.powers.filter((p) => p.authority.kind === "wallet");

async function LaunchLine() {
  await connection();
  const { launches } = await latestLaunches();
  if (!launches.length) return <span className="text-nr">NR</span>;
  const live = launches.filter((l) => l.singleKeyMint).length;
  return (
    <>
      <b className="text-fg">{live} of the {launches.length}</b> newest Solana pools on CoinGecko trade a token that one key can still mint
      (<Link href="/launches" className="text-accent hover:underline">see them live</Link>).
    </>
  );
}

async function SolLine() {
  const { rows } = await marketsFor(["solana"]);
  const s = rows.solana;
  if (!s?.price) return null;
  return (
    <>
      SOL trades at <b className="text-fg">${s.price.toFixed(2)}</b>
      {s.change7d !== null && <> ({s.change7d >= 0 ? "+" : ""}{s.change7d.toFixed(1)}% over 7 days)</>}
      <Ev id={s.evidenceId} />.
    </>
  );
}

export default function ReportPage() {
  if (!snapshot) return <Card>No snapshot yet.</Card>;
  const gen = new Date(snapshot.generatedAt);
  const { year, week } = isoWeek(gen);
  const tokens = snapshot.assets.filter((a) => a.assetType === "token");
  const exposed = tokens.reduce((t, a) => t + (a.marketCap.usd ?? 0), 0);
  const single = tokens.filter((a) => singleKeyPowers(a).length > 0).sort((a, b) => (b.marketCap.usd ?? 0) - (a.marketCap.usd ?? 0));
  const singleValue = single.reduce((t, a) => t + (a.marketCap.usd ?? 0), 0);
  const byPower = new Map<string, { n: number; v: number }>();
  for (const a of single)
    for (const t of new Set(singleKeyPowers(a).map((p) => p.type))) {
      const e = byPower.get(t) ?? { n: 0, v: 0 };
      byPower.set(t, { n: e.n + 1, v: e.v + (a.marketCap.usd ?? 0) });
    }
  const stable = tokens.filter((a) => a.sources.includes("stablecoin"));
  const stableSingle = stable.filter((a) => singleKeyPowers(a).length > 0);
  const xs = tokens.filter((a) => a.sources.includes("xstock"));
  const revoked = tokens.filter((a) => a.grade === "AAA").length;
  const hist = history();
  const prev = hist.length > 1 ? hist[hist.length - 2] : null;
  const t = snapshot.totals;
  const tweet = encodeURIComponent(
    `Solana Quantum Readiness, week ${week}: ${compactUsd(singleValue)} of Solana token value can still be minted, frozen or rewritten by a single Ed25519 key. Via Q-Grade`,
  );

  return (
    <article className="mx-auto max-w-3xl space-y-10">
      <header>
        <p className="badge">
          <span className="badge-dot">Week {week}, {year}</span> auto-generated from data
        </p>
        <h1 className="display rise mt-6 text-[clamp(2.8rem,6vw,5.2rem)]">Solana Quantum Readiness Report</h1>
        <p className="mt-4 text-muted">
          Snapshot of {gen.toUTCString()} · {t.assets} assets rated · every figure links to its CoinGecko or Solana RPC response.
        </p>
      </header>

      <section className="space-y-4 text-lg leading-relaxed text-fg/90">
        <p>
          <span className="display text-5xl text-gradient">{compactUsd(singleValue)}</span> of Solana token value — {single.length} of {tokens.length}{" "}
          rated tokens — can still be minted, frozen or rewritten by <b>a single Ed25519 key</b>. That is{" "}
          {((singleValue / (exposed || 1)) * 100).toFixed(1)}% of the {compactUsd(exposed)} we traced.
        </p>
        <p>
          Solana&apos;s plan protects wallets first: a PQ Key Registry targeting mainnet on <b>31 March 2027</b>, and Ed25519-PoKoS for
          seed-derived keys. Who migrates the <i>authority</i> keys behind tokens is still open — holders cannot do it for them. Those keys
          are what this report tracks.
        </p>
        <p className="text-base text-muted">
          <Suspense fallback="Loading market context…">
            <SolLine />
          </Suspense>{" "}
          <Suspense fallback="">
            <LaunchLine />
          </Suspense>
        </p>
      </section>

      <Card>
        <h2 className="display text-3xl">Where the single keys are</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[...byPower].sort((a, b) => b[1].v - a[1].v).map(([type, e]) => (
            <div key={type} className="rounded-2xl bg-panel2 p-4">
              <p className="text-xs text-muted">One key can {type === "mint" ? "mint" : type === "freeze" ? "freeze" : type === "upgrade" ? "rewrite the program" : "move balances (permanent delegate)"}</p>
              <p className="display mt-1 text-3xl"><Money usd={e.v} /></p>
              <p className="text-xs text-faint">{e.n} tokens · {POWER_LABEL[type]}</p>
            </div>
          ))}
        </div>
        <ol className="mt-6 space-y-2 text-sm">
          {single.slice(0, 10).map((a, i) => (
            <li key={a.asset} className="flex items-center gap-3">
              <span className="w-5 font-mono text-xs text-faint">{i + 1}</span>
              <TokenLogo src={a.cg?.imageUrl} symbol={a.symbol} size={22} />
              <Link href={`/asset/${a.asset}`} className="hover:underline">{a.symbol}</Link>
              <GradeBadge grade={a.grade} size="sm" />
              <span className="truncate text-xs text-muted">{singleKeyPowers(a).map((p) => POWER_LABEL[p.type]).join(", ")}</span>
              <span className="ml-auto font-mono tabular-nums"><Money usd={a.marketCap.usd} /><Ev id={a.marketCap.evidenceId} /></span>
            </li>
          ))}
        </ol>
      </Card>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          ["Stablecoins with a single-key power", `${stableSingle.length}/${stable.length}`, "freeze or permanent-delegate keys, mostly for compliance"],
          ["Tokenized stocks graded B", `${xs.filter((a) => a.grade === "B").length}/${xs.length}`, "one wallet holds the mint authority"],
          ["Tokens with nothing left to steal (AAA)", `${revoked}/${tokens.length}`, "authorities revoked or immutable"],
        ].map(([k, v, n]) => (
          <Card key={k}>
            <p className="text-xs text-muted">{k}</p>
            <p className="display mt-2 text-4xl tabular-nums">{v}</p>
            <p className="mt-2 text-xs text-faint">{n}</p>
          </Card>
        ))}
      </section>

      {prev && (
        <p className="text-sm text-muted">
          Since the previous snapshot ({prev.date}): value at risk {compactUsd(prev.valueAtRiskUsd)} → {compactUsd(t.valueAtRiskUsd)}, rated assets {prev.rated} →{" "}
          {t.rated}.
        </p>
      )}

      <Card>
        <h2 className="display text-3xl">The roadmap, with dates as targets</h2>
        <ol className="mt-5 space-y-4 border-l border-line pl-5">
          {ROADMAP.map((r) => (
            <li key={r.date} className="relative">
              <span className={`absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full ${r.status === "done" ? "bg-good" : "bg-amber"}`} />
              <p className="font-mono text-xs text-muted">{r.date} · {r.status === "done" ? "happened" : "target"}</p>
              <p className="mt-0.5 text-sm">{r.what}</p>
            </li>
          ))}
        </ol>
        <p className="mt-5 text-sm text-muted">
          Time to the 31 March 2027 target: <span className="font-mono text-amber"><Countdown deadline={snapshot.deadline} /></span>
        </p>
      </Card>

      <Card>
        <h2 className="display text-3xl">What to do now</h2>
        <ul className="mt-3 space-y-2 text-sm text-muted">
          <li><b className="text-fg">Holders:</b> nothing is required today. Know which of your tokens answer to one key — <Link href="/wallet" className="text-accent hover:underline">check your wallet</Link>.</li>
          <li><b className="text-fg">Issuers:</b> move mint, freeze and upgrade authorities from bare keypairs to a multisig or smart account that can rotate keys, and plan backup-key registration.</li>
          <li><b className="text-fg">Custodians and exchanges:</b> plan backup-key registration for managed accounts; keys without a seed phrase need the separate path that is not published yet.</li>
        </ul>
      </Card>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <a className="btn-primary" target="_blank" rel="noreferrer" href={`https://x.com/intent/tweet?text=${tweet}&url=${encodeURIComponent(`${appUrl()}/report`)}`}>
          Share this report on X
        </a>
        <Attribution />
      </footer>
      <p className="text-[11px] text-faint">
        Q-Grade scores are transparent heuristics of exposure and readiness, not security audits. We do not detect attacks and do not claim any key is
        broken. Roadmap dates are targets published by the Solana Foundation and Anza, not promises.
      </p>
    </article>
  );
}
