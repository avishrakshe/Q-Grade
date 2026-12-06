import { GRADES, type Snapshot } from "@q-grade/core";
import { BAND_COLOR, band } from "@/lib/format";
import { Money } from "./Currency";

/** Count of rated assets per grade. Bars carry direct labels (grade + count) so colour is never the only cue. */
export function GradeDistribution({ totals }: { totals: Snapshot["totals"] }) {
  const max = Math.max(1, ...GRADES.map((g) => totals.byGrade[g]));
  return (
    <div>
      <div className="flex h-44 items-end gap-[2px]" role="img" aria-label="Number of assets per grade">
        {GRADES.map((g) => {
          const n = totals.byGrade[g];
          const h = n ? Math.max(4, (n / max) * 100) : 0;
          return (
            <div key={g} className="group relative flex h-full flex-1 flex-col items-center justify-end">
              <span className="mb-1 font-mono text-xs text-fg tabular-nums">{n}</span>
              <div className="w-full max-w-10 rounded-t-[4px]" style={{ height: `${h}%`, background: BAND_COLOR[band(g)] }} />
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max rounded-md border border-line bg-panel2 px-2 py-1 text-xs group-hover:block">
                <div className="font-mono font-bold">{g}</div>
                <div>{n} assets</div>
                <div className="text-muted">
                  value <Money usd={totals.valueByGrade[g]} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[2px] border-t border-line pt-1">
        {GRADES.map((g) => (
          <span key={g} className="flex-1 text-center font-mono text-[11px] text-muted">
            {g}
          </span>
        ))}
      </div>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer">Show as table</summary>
        <table className="mt-2 w-full">
          <thead>
            <tr className="text-left">
              <th className="py-1">Grade</th>
              <th>Assets</th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            {GRADES.map((g) => (
              <tr key={g} className="border-t border-line">
                <td className="py-1 font-mono">{g}</td>
                <td className="tabular-nums">{totals.byGrade[g]}</td>
                <td>
                  <Money usd={totals.valueByGrade[g]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
