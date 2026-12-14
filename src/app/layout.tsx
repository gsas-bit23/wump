import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Bricolage_Grotesque, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import NavHeader from "@/components/NavHeader";
import Footer from "@/components/Footer";
import MotionShell from "@/components/motion/MotionShell";
import { SITE_URL, canonical } from "@/lib/site";

const shoulders = Big_Shoulders({ subsets: ["latin"], weight: "variable", axes: ["opsz"], variable: "--font-shoulders", display: "swap", adjustFontFallback: false, fallback: ["Arial Narrow", "system-ui", "sans-serif"] });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: "variable", variable: "--font-bricolage", display: "swap" });
const iserif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["italic"], variable: "--font-iserif", display: "swap", preload: false });
const jbmono = JetBrains_Mono({ subsets: ["latin"], weight: "variable", variable: "--font-jbmono", display: "swap" });

export const viewport: Viewport = {
  themeColor: "#0b0a09",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  // Vercel previews resolve OG image URLs to their own deployment unless NEXT_PUBLIC_SITE_URL is set
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL ? new URL(SITE_URL) : undefined,
  title: "wump — know when callers dump",
  applicationName: "wump",
  alternates: { canonical: canonical("/") },
  description:
    "Paste any Solana token: see when the KOLs who called it usually peaked (tested on 4,544 held-out calls) and whether a fresh pump.fun graduate tends to hold. Data by Coingecko API.",
  openGraph: {
    title: "wump — know when callers dump",
    description:
      "When the KOLs who called a Solana token usually peaked, and LOW/MED/HIGH hold odds for fresh pump.fun graduates. Pre-registered and tested on held-out data.",
    type: "website",
    siteName: "wump",
    url: canonical("/"),
  },
  twitter: {
    card: "summary_large_image",
    title: "wump — know when callers dump",
    description:
      "When the KOLs who called a Solana token usually peaked, and LOW/MED/HIGH hold odds for fresh pump.fun graduates.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${shoulders.variable} ${bricolage.variable} ${iserif.variable} ${jbmono.variable}`}>
      <body className="flex min-h-screen flex-col text-bone antialiased">
        <a href="#main" className="sr-only z-[80] bg-volt px-3 py-2 font-mono text-xs text-ink focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Skip to content
        </a>
        <MotionShell>
          <NavHeader />
          <main id="main" className="w-full flex-1">
            {children}
          </main>
          <Footer />
        </MotionShell>
      </body>
    </html>
  );
}
