import type { Metadata } from "next";
import { Geist, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { CurrencyProvider, CurrencyToggle } from "@/components/Currency";
import { snapshot } from "@/lib/data";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const instrument = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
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
    <html lang="en" className={`${geistSans.variable} ${instrument.variable} ${jetMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <CurrencyProvider usdInr={snapshot?.fx?.usdInr ?? null}>
          <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/70 backdrop-blur-xl">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-8 gap-y-2 px-6 py-4">
              <Link href="/" className="group flex items-baseline gap-1">
                <span className="display text-3xl italic">Q</span>
                <span className="h-[2px] w-5 translate-y-[-6px] bg-accent transition-all group-hover:w-8" />
                <span className="display text-3xl">Grade</span>
              </Link>
              <nav className="flex flex-wrap gap-5 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="transition-colors hover:text-accent">
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto">
                <CurrencyToggle />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-6 py-10">{children}</main>
          <footer className="mt-24 border-t border-line">
            <div className="mx-auto grid max-w-[1400px] gap-8 px-6 py-12 md:grid-cols-[2fr_1fr]">
              <p className="display text-4xl text-muted md:text-5xl">
                Who holds the keys,
                <br />
                <span className="italic text-fg">and are they ready?</span>
              </p>
              <div className="space-y-2 self-end text-xs text-muted">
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
