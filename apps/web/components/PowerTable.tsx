import type { Power } from "@q-grade/core";
import { powerGrade } from "@q-grade/core";
import { KIND_LABEL, POWER_LABEL, ktcLabel } from "@/lib/format";
import { Addr, ChainOfControl, Ev, GradeBadge } from "./ui";

export function PowerTable({ powers }: { powers: Power[] }) {
  if (!powers.length) return <p className="text-sm text-muted">No powers found.</p>;
  return (
    <div className="space-y-4">
      {powers.map((p, i) => (
        <div key={`${p.type}-${p.program ?? ""}-${i}`} className="rounded-lg border border-line p-4">
          <div className="flex flex-wrap items-center gap-3">
            <GradeBadge grade={powerGrade(p)} size="sm" />
            <span className="font-medium">{POWER_LABEL[p.type]}</span>
            <span className="text-xs text-muted">weight {p.weight}</span>
            <span className="text-xs text-muted">
              held by <span className="text-fg">{KIND_LABEL[p.authority.kind]}</span>
            </span>
            <span className="text-xs text-muted">
              KtC <span className="font-mono text-fg">{ktcLabel(p.authority.ktc)}</span>
            </span>
            <span className={`text-xs ${p.protected ? "text-good" : "text-muted"}`}>
              {p.protected ? "PQ-protected" : "no PQ backup"}
            </span>
            {p.changedRecently === true && <span className="text-xs text-bad">authority changed in last 30 days</span>}
            {p.changeEvidence?.[0] && <Ev id={p.changeEvidence[0]} />}
          </div>
          {p.program && (
            <p className="mt-1 text-xs text-muted">
              {p.reason}: <Addr a={p.program} />
            </p>
          )}
          <div className="mt-2">
            <ChainOfControl node={p.authority} />
          </div>
        </div>
      ))}
    </div>
  );
}
