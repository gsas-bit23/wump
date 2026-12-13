import type { Metadata } from "next";
import { JetBrains_Mono, Lilita_One, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import NavHeader from "@/components/NavHeader";
import Footer from "@/components/Footer";

const lilita = Lilita_One({ subsets: ["latin"], weight: "400", variable: "--font-lilita" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-jbmono" });

export const metadata: Metadata = {
  title: "wump — know when callers dump",
  description:
    "Paste any Solana token: see when the KOLs who called it usually peaked (tested on 4,544 held-out calls) and whether a fresh pump.fun graduate tends to hold. Data by Coingecko API.",
  openGraph: {
    title: "wump — know when callers dump",
    description:
      "When the KOLs who called a Solana token usually peaked, and LOW/MED/HIGH hold odds for fresh pump.fun graduates. Pre-registered and tested on held-out data.",
    type: "website",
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
