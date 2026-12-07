"use client";
import { useRef, type ReactNode } from "react";

/** Pointer-following 3D tilt with a soft glare. Pure CSS transforms; disabled by prefers-reduced-motion (globals.css). */
export function Tilt({ children, max = 10, className = "" }: { children: ReactNode; max?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const set = (rx: number, ry: number, gx = 50, gy = 50) => {
    const s = ref.current?.style;
    if (!s) return;
    s.setProperty("--rx", `${rx}deg`);
    s.setProperty("--ry", `${ry}deg`);
    s.setProperty("--gx", `${gx}%`);
    s.setProperty("--gy", `${gy}%`);
  };
  return (
    <div
      ref={ref}
      className={`tilt relative ${className}`}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        set((0.5 - py) * max, (px - 0.5) * max, px * 100, py * 100);
      }}
      onPointerLeave={() => set(0, 0)}
    >
      {children}
      <div className="tilt-glare pointer-events-none absolute inset-0 rounded-[inherit]" />
    </div>
  );
}
