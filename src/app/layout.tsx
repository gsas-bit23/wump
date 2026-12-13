import type { Metadata } from "next";
import { JetBrains_Mono, Lilita_One, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import NavHeader from "@/components/NavHeader";
import Footer from "@/components/Footer";

const lilita = Lilita_One({ subsets: ["latin"], weight: "400", variable: "--font-lilita" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-jbmono" });

export const metadata: Metadata = {
  title: "wump — see who dumps, and where",
  description:
    "Paste any Solana token and see the exact prices where its top holders usually take profit, KOL post-shill dump windows, and pump.fun graduation odds. Data by Coingecko API.",
  openGraph: {
    title: "wump — see who dumps, and where",
    description:
      "Solana sell-wall forecast from top holders' own historical exit multiples, KOL dump timing, and graduation crowd odds.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "wump — see who dumps, and where",
    description: "See where a Solana token's whales usually sell before you buy.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${lilita.variable} ${jakarta.variable} ${jbmono.variable}`}>
      <body className="flex min-h-screen flex-col text-fg antialiased">
        <NavHeader />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-6 sm:px-6">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
