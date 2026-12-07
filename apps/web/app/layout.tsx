import type { Metadata } from "next";
import { Bricolage_Grotesque, Fraunces, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { CurrencyProvider, CurrencyToggle } from "@/components/Currency";
import { MOTION_BOOT, MotionToggle } from "@/components/MotionToggle";
import { snapshot } from "@/lib/data";
import "./globals.css";

// Fraunces: soft, "wonky" variable serif for display (SOFT / WONK / opsz axes drive the kinetic headline).
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], style: ["normal", "italic"], axes: ["SOFT", "WONK", "opsz"] });
// Bricolage Grotesque: warm, slightly quirky grotesque for body and UI.
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], axes: ["opsz", "wdth"] });
const jetMono = JetBrains_Mono({ variable: "--font-jet-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Q-Grade — post-quantum readiness of Solana assets",
  description:
    "Who can move, mint, freeze or rewrite a Solana asset, how many keys an attacker would need, and whether those keys have a post-quantum backup.",
};

const NAV = [
  ["/", "Index"],
  ["/sectors", "Sectors"],
  ["/dex", "DEXs"],
  ["/treasuries", "Treasuries"],
  ["/wallet", "Wallet"],
  ["/register", "Backup"],
  ["/method", "Method"],
] as const;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${bricolage.variable} ${jetMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <CurrencyProvider usdInr={snapshot?.fx?.usdInr ?? null}>
          <header className="sticky top-3 z-40 mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-[1400px] rounded-full border border-line/80 bg-panel/75 shadow-[0_10px_30px_-18px_#6b4a2f55] backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-2.5">
              <Link href="/" className="group flex items-center gap-2" aria-label="Q-Grade home">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-espresso font-[family-name:var(--font-fraunces)] text-lg italic text-cream transition-transform duration-500 group-hover:rotate-[-12deg]">
                  Q
                </span>
                <span className="display text-2xl">Grade</span>
              </Link>
              <nav className="flex flex-wrap gap-1 text-sm">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="rounded-full px-3 py-1 text-muted transition-colors hover:bg-panel2 hover:text-fg">
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto flex items-center gap-3">
                <MotionToggle />
                <CurrencyToggle />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-12">{children}</main>
          <footer className="espresso mt-24 rounded-t-[2.5rem]">
            <div className="mx-auto grid max-w-[1400px] gap-10 px-6 py-16 md:grid-cols-[2fr_1fr]">
              <p className="display display-soft text-5xl md:text-7xl">
                Who holds the keys,
                <br />
                <span className="italic text-[#f2a57c]">and are they ready?</span>
              </p>
              <div className="space-y-2 self-end text-xs text-[#b7a895]">
                <p>Ratings describe who controls an asset onchain. They are not investment advice.</p>
                <p>QAMC is a stress test, not a price.</p>
                <p>Data provided by CoinGecko · Solana RPC · Backup registry: devnet prototype, not the official Solana program.</p>
              </div>
            </div>
          </footer>
        </CurrencyProvider>
      </body>
    </html>
  );
}
