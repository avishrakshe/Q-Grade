import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { CurrencyProvider, CurrencyToggle } from "@/components/Currency";
import { snapshot } from "@/lib/data";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Q-Grade — post-quantum readiness of Solana assets",
  description:
    "Who can move, mint, freeze or rewrite a Solana asset, how many keys an attacker would need, and whether those keys have a post-quantum backup.",
};

const NAV = [
  ["/", "Overview"],
  ["/sectors", "Sectors"],
  ["/dex", "DEXs"],
  ["/treasuries", "Treasuries"],
  ["/wallet", "Wallet check"],
  ["/register", "Register backup"],
  ["/method", "Method"],
] as const;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <CurrencyProvider usdInr={snapshot?.fx?.usdInr ?? null}>
          <header className="border-b border-line">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
              <Link href="/" className="font-mono text-lg font-bold tracking-tight">
                Q<span className="text-accent">-</span>Grade
              </Link>
              <nav className="flex flex-wrap gap-4 text-sm text-muted">
                {NAV.map(([href, label]) => (
                  <Link key={href} href={href} className="hover:text-fg">
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="ml-auto">
                <CurrencyToggle />
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
          <footer className="border-t border-line">
            <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted">
              Ratings describe who controls an asset onchain. They are not investment advice. QAMC is a stress test, not a price.
            </div>
          </footer>
        </CurrencyProvider>
      </body>
    </html>
  );
}
