import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter_Tight } from "next/font/google";
import Link from "next/link";
import { CurrencyProvider, CurrencyToggle } from "@/components/Currency";
import { MOTION_BOOT, MotionToggle } from "@/components/MotionToggle";
import { snapshot } from "@/lib/data";
import "./globals.css";

const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });
const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Q-Grade — post-quantum readiness of Solana assets",
  description:
    "Who can move, mint, freeze or rewrite a Solana asset, how many keys an attacker would need, and whether those keys have a post-quantum backup.",
};

const NAV = [
  ["/#index", "Index"],
  ["/report", "Report"],
  ["/launches", "Launches"],
  ["/sectors", "Sectors"],
  ["/treasuries", "Treasuries"],
  ["/wallet", "Wallet"],
  ["/method", "Method"],
  ["/app", "Get the app"],
] as const;

function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <defs>
        <linearGradient id="qg-m" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb547" />
          <stop offset="1" stopColor="#ff5a2f" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="8" fill="url(#qg-m)" />
      <circle cx="13" cy="13" r="6.2" fill="none" stroke="#140d08" strokeWidth="2.6" />
      <path d="M16.5 16.5 21 21" stroke="#140d08" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${interTight.variable} ${geist.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <CurrencyProvider usdInr={snapshot?.fx?.usdInr ?? null}>
          <header className="glass sticky top-3 z-40 mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-[1200px] rounded-full shadow-[0_20px_40px_-24px_#000]">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-2 pl-3 pr-2">
              <Link href="/" className="flex items-center gap-2" aria-label="Q-Grade home">
                <Mark />
                <span className="display text-lg tracking-[-0.03em]">Q-Grade</span>
              </Link>
              <nav className="flex flex-wrap gap-0.5 text-sm">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="rounded-full px-3 py-1.5 text-muted transition-colors hover:bg-white/5 hover:text-fg">
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto flex items-center gap-2">
                <MotionToggle />
                <CurrencyToggle />
                <Link href="/register" className="btn-primary !py-2 !text-[13px]">
                  Add PQ backup
                </Link>
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-14">{children}</main>
          <footer className="relative mt-28 overflow-hidden border-t border-line">
            <div className="mx-auto grid max-w-[1200px] gap-10 px-5 pt-14 md:grid-cols-[1.4fr_1fr_1fr]">
              <div>
                <div className="flex items-center gap-2">
                  <Mark />
                  <span className="display text-xl">Q-Grade</span>
                </div>
                <p className="mt-4 max-w-sm text-sm text-muted">
                  Who holds the keys behind Solana assets, and are they ready for quantum computers? Ratings describe onchain control, not
                  investment merit.
                </p>
              </div>
              <div className="space-y-2 text-sm">
                <p className="text-faint">Explore</p>
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="block text-muted hover:text-fg">
                    {label}
                  </Link>
                ))}
              </div>
              <div className="space-y-2 text-xs text-muted">
                <p className="text-sm text-faint">Notes</p>
                <p>QAMC is a stress test, not a price.</p>
                <p>Backup registry: devnet prototype — not the official Solana program.</p>
                <p>
                  Data provided by{" "}
                  <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="text-fg underline decoration-dotted">
                    CoinGecko
                  </a>{" "}
                  · Solana RPC.
                </p>
              </div>
            </div>
            <p
              aria-hidden
              className="display pointer-events-none mt-10 select-none text-center text-[clamp(6rem,22vw,20rem)] leading-[0.78] tracking-[-0.07em]"
              style={{ background: "linear-gradient(180deg,#2b241e,#0b0907 85%)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}
            >
              Q-GRADE
            </p>
          </footer>
        </CurrencyProvider>
      </body>
    </html>
  );
}
