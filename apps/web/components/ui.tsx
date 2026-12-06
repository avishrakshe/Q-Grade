import Link from "next/link";
import type { AuthorityNode, Grade } from "@q-grade/core";
import { BAND_COLOR, KIND_LABEL, band, explorer, ktcLabel, short } from "@/lib/format";

export function GradeBadge({ grade, size = "md" }: { grade: Grade; size?: "sm" | "md" | "xl" }) {
  const c = BAND_COLOR[band(grade)];
  const sz = size === "xl" ? "text-5xl px-5 py-3" : size === "sm" ? "text-xs px-1.5 py-0.5" : "text-sm px-2 py-0.5";
  return (
    <span
      className={`inline-block rounded-md font-mono font-bold tracking-wide ${sz}`}
      style={{ color: c, background: `${c}1f`, boxShadow: `inset 0 0 0 1px ${c}66` }}
      aria-label={`grade ${grade}`}
    >
      {grade}
    </span>
  );
}

/** Small source marker next to every number: opens the evidence record. */
export function Ev({ id }: { id?: string | null }) {
  if (!id) return null;
  return (
    <Link
      href={`/evidence/${id}`}
      prefetch={false}
      title="Source: open evidence record"
      className="ml-1 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-line align-super text-[8px] text-muted hover:border-accent hover:text-accent"
    >
      i
    </Link>
  );
}

export function Addr({ a, cluster, n = 4 }: { a: string | null | undefined; cluster?: "devnet"; n?: number }) {
  if (!a) return <span className="font-mono text-muted">—</span>;
  return (
    <a href={explorer.address(a, cluster)} target="_blank" rel="noreferrer" className="font-mono text-accent hover:underline" title={a}>
      {short(a, n)}
    </a>
  );
}

export function Attribution() {
  return (
    <p className="text-xs text-muted">
      Data provided by{" "}
      <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="text-fg underline decoration-dotted">
        CoinGecko
      </a>
      . Onchain data from Solana RPC.
    </p>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-panel p-5 ${className}`}>{children}</section>;
}

/** token → authority → program → upgrade authority → multisig → member keys */
export function ChainOfControl({ node, depth = 0 }: { node: AuthorityNode; depth?: number }) {
  const label = KIND_LABEL[node.kind] ?? node.kind;
  return (
    <div className={depth ? "ml-4 border-l border-line pl-3" : ""}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 text-sm">
        <span className="rounded bg-panel2 px-1.5 py-0.5 text-xs text-muted">{label}</span>
        {node.address && <Addr a={node.address} />}
        {node.kind !== "none" && node.kind !== "final" && (
          <span className="text-xs text-muted">
            KtC <span className="font-mono text-fg">{ktcLabel(node.ktc)}{node.ktcLowerBound ? "+" : ""}</span>
          </span>
        )}
        {node.threshold !== undefined && (
          <span className="text-xs text-muted">
            {node.threshold}-of-{node.members?.length}
            {node.squadsVersion ? ` · Squads v${node.squadsVersion}` : ""}
            {node.timeLockSeconds ? ` · time lock ${node.timeLockSeconds}s` : " · no time lock"}
          </span>
        )}
        {node.kind === "pda" && node.program && (
          <span className="text-xs text-muted">
            signed by program <Addr a={node.program} />
            {node.inferred && <span title={`inferred from ${node.inferredFrom}`}> (inferred)</span>}
          </span>
        )}
        {node.note && <span className="text-xs text-muted">— {node.note}</span>}
        {node.evidence[0] && <Ev id={node.evidence[0]} />}
      </div>
      {node.programAuthority && (
        <div className="ml-4 border-l border-line pl-3">
          <div className="py-1 text-xs text-muted">program upgrade authority</div>
          <ChainOfControl node={node.programAuthority} depth={0} />
        </div>
      )}
      {node.members?.map((m, i) => <ChainOfControl key={`${m.address}-${i}`} node={m} depth={depth + 1} />)}
    </div>
  );
}
