/** Splits a phrase into words that rise in one after another and swell (SOFT/WONK/weight axes) on hover. */
export function Kinetic({ parts, className = "", start = 0 }: { parts: { text: string; className?: string }[]; className?: string; start?: number }) {
  let i = start;
  return (
    <span className={`kinetic ${className}`}>
      {parts.map((p, pi) =>
        p.text
          .split(" ")
          .filter(Boolean)
          .map((w, wi) => (
            <span key={`${pi}-${wi}`}>
              <span className={`w ${p.className ?? ""}`} style={{ "--i": i++ } as React.CSSProperties}>
                {w}
              </span>{" "}
            </span>
          )),
      )}
    </span>
  );
}
