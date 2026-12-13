import type { Metadata } from "next";
import { JetBrains_Mono, Lilita_One, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import NavHeader from "@/components/NavHeader";
import Footer from "@/components/Footer";

const lilita = Lilita_One({ subsets: ["latin"], weight: "400", variable: "--font-lilita" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-jakarta" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-jbmono" });

export const metadata: Metadata = {
  title: "wump — past exit habits of Solana's top holders",
  description:
    "Paste any Solana token to inspect where today's top holders took profit on past tokens (their own history), plus KOL past-call patterns and pump.fun graduation history. Historical — not a prediction. Data by Coingecko API.",
  openGraph: {
    title: "wump — past exit habits of Solana's top holders",
    description:
      "Where today's top Solana holders took profit on past tokens (their own history), plus KOL past-call patterns and graduation history. Historical — not a prediction.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "wump — past exit habits of Solana's top holders",
    description:
      "Past exit habits of today's top Solana holders, KOL past-call patterns & graduation history. Historical — not a prediction.",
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
