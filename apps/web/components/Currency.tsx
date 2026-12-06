"use client";
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { compactUsd } from "@/lib/format";

type Cur = "USD" | "INR";
const Ctx = createContext<{ cur: Cur; rate: number | null; set: (c: Cur) => void }>({ cur: "USD", rate: null, set: () => {} });

// the saved preference lives in localStorage; USD on the server and during hydration
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const readPref = (): Cur => (localStorage.getItem("qg-cur") === "INR" ? "INR" : "USD");

export function CurrencyProvider({ usdInr, children }: { usdInr: number | null; children: ReactNode }) {
  const pref = useSyncExternalStore(subscribe, readPref, () => "USD" as Cur);
  const cur: Cur = pref === "INR" && usdInr ? "INR" : "USD";
  const set = (c: Cur) => {
    localStorage.setItem("qg-cur", c);
    listeners.forEach((l) => l());
  };
  return <Ctx.Provider value={{ cur, rate: usdInr, set }}>{children}</Ctx.Provider>;
}

export function Money({ usd, className }: { usd: number | null | undefined; className?: string }) {
  const { cur, rate } = useContext(Ctx);
  const c = cur === "INR" && rate ? "INR" : "USD";
  return <span className={className}>{compactUsd(usd, c, rate ?? 1)}</span>;
}

export function CurrencyToggle() {
  const { cur, rate, set } = useContext(Ctx);
  if (!rate) return null;
  return (
    <div className="inline-flex rounded-md border border-line text-xs" role="group" aria-label="Currency">
      {(["USD", "INR"] as const).map((c) => (
        <button
          key={c}
          onClick={() => set(c)}
          aria-pressed={cur === c}
          className={`px-2 py-1 ${cur === c ? "bg-panel2 text-fg" : "text-muted hover:text-fg"}`}
        >
          {c === "USD" ? "$ USD" : "₹ INR"}
        </button>
      ))}
    </div>
  );
}
