import Link from "next/link";
import { Suspense } from "react";
import { GRADES, type SnapshotAsset } from "@q-grade/core";
import { Money } from "@/components/Currency";
import { TokenLogo } from "@/components/TokenLogo";
import { Attribution, Card, Ev, GradeBadge } from "@/components/ui";
import { snapshot } from "@/lib/data";
import { BAND_COLOR, band } from "@/lib/format";
import { CG_SECTORS, sectorMembers } from "@/lib/sectors";

export const metadata = { title: "Sectors — Q-Grade" };

const singleKey = (a: SnapshotAsset) => a.powers.some((p) => p.authority.kind === "wallet");

interface Row {
  id: string;
  name: string;
  list: SnapshotAsset[];
  evidence?: string;
}

function stats(list: SnapshotAsset[]) {
  const tokens = list.filter((a) => a.assetType === "token");
  const exposed = tokens.reduce((t, a) => t + (a.marketCap.usd ?? 0), 0);
  const single = tokens.filter(singleKey);
  const singleValue = single.reduce((t, a) => t + (a.marketCap.usd ?? 0), 0);
  const atRisk = tokens.reduce((t, a) => t + (a.valueAtRiskUsd ?? 0), 0);
  const ready = tokens.filter((a) => band(a.grade) === "good").length;
  return { n: tokens.length, exposed, single: single.length, singleValue, atRisk, readyShare: tokens.length ? ready / tokens.length : 0 };
}

function SectorCard({ s }: { s: Row }) {
  const st = stats(s.list);
  const counts = GRADES.map((g) => [g, s.list.filter((a) => a.grade === g).length] as const).filter(([, n]) => n > 0);
  const top = [...s.list].sort((a, b) => (b.marketCap.usd ?? 0) - (a.marketCap.usd ?? 0)).slice(0, 5);
  return (
    <Card className="reveal">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="display text-3xl">{s.name}</h2>
        <span className="font-mono text-xs text-muted">{st.n} rated{s.evidence && <Ev id={s.evidence} />}</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-[11px] text-muted">Ready (AAA–A)</p>
          <p className="display text-2xl tabular-nums text-good">{Math.round(st.readyShare * 100)}%</p>
        </div>
        <div>
          <p className="text-[11px] text-muted">Single-key value</p>
          <p className="display text-2xl tabular-nums text-bad"><Money usd={st.singleValue} /></p>
        </div>
        <div>
          <p className="text-[11px] text-muted">Exposed value</p>
          <p className="display text-2xl tabular-nums"><Money usd={st.exposed} /></p>
        </div>
      </div>
      <div className="mt-4 flex h-3 gap-[2px] overflow-hidden rounded" role="img" aria-label={counts.map(([g, n]) => `${g} ${n}`).join(", ")}>
        {counts.map(([g, n]) => (
          <div key={g} style={{ flexGrow: n, background: BAND_COLOR[band(g)] }} title={`${g}: ${n}`} />
        ))}
      </div>
      <p className="mt-1 font-mono text-[11px] text-muted">{counts.map(([g, n]) => `${g} ${n}`).join(" · ") || "no rated assets"}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {top.map((a) => (
          <li key={a.asset} className="flex items-center gap-2.5">
            <TokenLogo src={a.cg?.imageUrl} symbol={a.symbol} size={22} />
            <GradeBadge grade={a.grade} size="sm" />
            <Link href={`/asset/${a.asset}`} className="hover:underline">
              {a.symbol ?? a.name}
            </Link>
            {singleKey(a) && <span className="rounded-full bg-bad/15 px-1.5 text-[10px] text-bad">1 key</span>}
            <span className="ml-auto tabular-nums text-muted">
              <Money usd={a.marketCap.usd} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

async function CategorySectors() {
  const { members, evidence, error } = await sectorMembers();
  const byCg = new Map<string, SnapshotAsset[]>();
  for (const a of snapshot!.assets) {
    const id = a.cg?.coingeckoId;
    if (!id) continue;
    byCg.set(id, [...(byCg.get(id) ?? []), a]);
  }
  const rows: Row[] = CG_SECTORS.map((s) => ({
    id: s.id,
    name: s.name,
    list: (members[s.id] ?? []).flatMap((id) => byCg.get(id) ?? []),
    evidence: evidence[s.id],
  })).filter((r) => r.list.length > 0);
  rows.sort((a, b) => stats(b.list).readyShare - stats(a.list).readyShare);
  if (!rows.length) return <Card>CoinGecko categories unavailable right now (NR){error ? `: ${error.slice(0, 120)}` : ""}.</Card>;
  return (
    <>
      <Card>
        <p className="eyebrow">Readiness by sector</p>
        <div className="mt-4 space-y-3">
          {rows.map((r) => {
            const st = stats(r.list);
            return (
              <div key={r.id} className="grid grid-cols-[9rem_1fr_4rem] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_5rem]">
                <span>{r.name}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-panel2" role="img" aria-label={`${r.name}: ${Math.round(st.readyShare * 100)}% ready`}>
                  <div className="grow h-full rounded-full" style={{ width: `${st.readyShare * 100}%`, background: BAND_COLOR.good }} />
                </div>
                <span className="text-right font-mono tabular-nums">{Math.round(st.readyShare * 100)}%</span>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-faint">Share of rated tokens in each CoinGecko category graded AAA, AA or A (multisig ≥ 3 keys, or nothing left to steal).</p>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        {rows.map((r) => (
          <SectorCard key={r.id} s={r} />
        ))}
      </div>
    </>
  );
}

export default function SectorsPage() {
  if (!snapshot) return <Card>No snapshot yet.</Card>;
  const longTail: Row = {
    id: "long-tail",
    name: "Long tail (by DEX volume)",
    list: snapshot.assets.filter((a) => a.assetType === "token" && a.sources.length === 1 && a.sources[0] === "megafilter"),
  };
  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <h1 className="display rise text-[clamp(3.5rem,7vw,6.5rem)]">Sectors</h1>
        <p className="mt-4 text-lg text-muted">
          Which corners of Solana are most and least quantum-ready? Sectors come from CoinGecko categories; grades come from the keys onchain.
        </p>
      </div>
      <Suspense fallback={<Card>Loading CoinGecko categories…</Card>}>
        <CategorySectors />
      </Suspense>
      <div className="grid gap-6 md:grid-cols-2">
        <SectorCard s={longTail} />
      </div>
      <Attribution />
    </div>
  );
}
