import type { Metadata } from "next";
import { Attribution } from "@/components/ui";

// GitHub serves the newest release asset at this stable path, so the button never goes stale.
const APK_URL = "https://github.com/avishrakshe/q-shield/releases/latest/download/q-shield.apk";
const RELEASES_URL = "https://github.com/avishrakshe/q-shield/releases";
const SOURCE_URL = "https://github.com/avishrakshe/q-shield";

export const metadata: Metadata = {
  title: "Q-Shield for Android: Q-Grade in your pocket",
  description:
    "Check any Solana token before you buy, see your wallet's quantum exposure and rehearse a post-quantum backup key. Free Android APK for Solana Mobile and Seeker.",
};

const SCREENS: [string, string][] = [
  ["/app/scan.png", "Scan any token and get its Q-Grade dial"],
  ["/app/report.png", "Key map: how many keys an attacker must break"],
];

const FEATURES: [string, string][] = [
  ["Scan any token", "Paste a mint, a Solscan or explorer link, or scan a QR code. Get the grade in seconds, live from mainnet."],
  ["Key map", "Every power over a token (mint, freeze, upgrade, delegate), who holds it, and how many keys a quantum attacker must break."],
  ["My exposure", "Connect any Mobile Wallet Adapter wallet, read-only. See how much of your value sits behind single keys."],
  ["Watchlist alerts", "Get a notification when a watched token's grade drops or its authority moves. Checked in the background."],
  ["PQ backup rehearsal", "Generate an ML-DSA-44 key on the phone and commit it on devnet, the way Solana's PQ registry will work."],
  ["Seeker Pro", "Seeker Genesis Token holders get an unlimited watchlist, verified onchain. Shows your .skr name."],
];

function AndroidIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M17.6 9.48 19.44 6.3a.38.38 0 0 0-.66-.38l-1.87 3.23A11.5 11.5 0 0 0 12 8.13c-1.77 0-3.42.39-4.91 1.02L5.22 5.92a.38.38 0 0 0-.66.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52ZM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z" />
    </svg>
  );
}

export default function AppPage() {
  return (
    <div className="relative space-y-24">
      <div className="glow" aria-hidden />

      <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div className="rise space-y-6">
          <span className="badge">
            <span className="badge-dot">New</span> Android · Solana Mobile · Seeker
          </span>
          <h1 className="display text-[clamp(3.5rem,8vw,7rem)]">
            Q-Shield<span className="text-gradient">.</span>
          </h1>
          <p className="max-w-xl text-lg text-muted">
            Q-Grade in your pocket. Check any Solana token before you buy, see how exposed your wallet is to a quantum attacker, and
            rehearse your post-quantum backup key.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a href={APK_URL} className="btn-primary !px-6 !py-3.5 !text-base" download>
              <AndroidIcon />
              Download APK
            </a>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer" className="btn-ghost !py-3.5">
              Source on GitHub ↗
            </a>
          </div>
          <p className="text-xs text-faint">
            v1.0.0 · Android 7.0+ (arm64) · free · from{" "}
            <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="underline decoration-dotted hover:text-fg">
              GitHub Releases
            </a>
            . No API keys ship in the app: market data comes through the Q-Grade API.
          </p>
        </div>

        <div className="relative flex justify-center gap-4 lg:justify-end">
          {SCREENS.slice(0, 2).map(([src, alt], i) => (
            <figure
              key={src}
              className={`panel overflow-hidden rounded-[2.2rem] p-1.5 ${i === 0 ? "rise" : "rise mt-14 hidden sm:block"}`}
              style={{ animationDelay: `${150 + i * 150}ms` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static screenshots, no optimisation needed */}
              <img src={src} alt={alt} width={260} height={578} className="block w-[220px] rounded-[1.8rem] sm:w-[240px]" />
            </figure>
          ))}
        </div>
      </section>

      <section className="space-y-8">
        <div className="space-y-2">
          <p className="eyebrow">What it does</p>
          <h2 className="display text-[clamp(2.2rem,4vw,3.4rem)]">Built for the moment before you sign.</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([title, body]) => (
            <div key={title} className="panel lift rounded-3xl p-6">
              <h3 className="display text-xl">{title}</h3>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid items-start gap-10 lg:grid-cols-[1fr_1.1fr]">
        <figure className="panel mx-auto flex flex-col items-center gap-4 rounded-[2.2rem] px-10 py-9">
          {/* eslint-disable-next-line @next/next/no-img-element -- static app icon */}
          <img src="/app/icon.png" alt="Q-Shield app icon" width={192} height={192} className="block w-[160px] rounded-[2.2rem]" />
          <figcaption className="text-center text-sm text-muted">Q-Shield · v1.0.0 · 54 MB</figcaption>
        </figure>
        <div className="space-y-6">
          <div className="space-y-2">
            <p className="eyebrow">Install in a minute</p>
            <h2 className="display text-[clamp(2.2rem,4vw,3.4rem)]">Three steps.</h2>
          </div>
          <ol className="space-y-4">
            {[
              ["Download the APK", "Tap Download APK on your Android phone, or open this page on it."],
              ["Allow the install", "Android asks once to allow installs from your browser. Q-Shield is open source and signed."],
              ["Open and scan", "Try USDC or BONK, then connect your wallet (Phantom, Solflare or the Seeker's Seed Vault) for your exposure."],
            ].map(([t, b], i) => (
              <li key={t} className="panel flex gap-4 rounded-3xl p-5">
                <span className="display grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#ff7a2f22] text-accent">{i + 1}</span>
                <div>
                  <p className="font-medium text-fg">{t}</p>
                  <p className="text-sm text-muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
          <a href={APK_URL} className="btn-primary" download>
            <AndroidIcon />
            Download Q-Shield
          </a>
          <Attribution />
        </div>
      </section>
    </div>
  );
}
