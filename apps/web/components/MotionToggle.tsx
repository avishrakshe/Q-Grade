"use client";

import { useSyncExternalStore } from "react";

/** User-controlled motion (2026 accessibility norm): persists to localStorage, sets html[data-motion]. */
const KEY = "qg-motion";
const listeners = new Set<() => void>();

function read(): "on" | "off" {
  try {
    return localStorage.getItem(KEY) === "off" ? "off" : "on";
  } catch {
    return "on";
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function MotionToggle() {
  const motion = useSyncExternalStore(subscribe, read, () => "on" as const);
  const toggle = () => {
    const next = motion === "on" ? "off" : "on";
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    document.documentElement.dataset.motion = next;
    listeners.forEach((l) => l());
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={motion === "off"}
      title={motion === "on" ? "Reduce motion" : "Allow motion"}
      className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted transition-colors hover:border-accent hover:text-accent"
    >
      <span className={`h-1.5 w-1.5 rounded-full ${motion === "on" ? "bg-accent" : "bg-faint"}`} />
      motion {motion}
    </button>
  );
}

/** Runs before paint so a saved "off" never flashes animation. */
export const MOTION_BOOT = `try{if(localStorage.getItem("${KEY}")==="off")document.documentElement.dataset.motion="off"}catch(e){}`;
