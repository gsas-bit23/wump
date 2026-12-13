import type { Metadata } from "next";
import TokenMapView from "@/components/TokenMapView";
import { isValidMint } from "@/lib/parse-mint";
import { getCachedSellMap } from "@/lib/sell-map";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mint: string }>;
}): Promise<Metadata> {
  const { mint } = await params;
  const cached = isValidMint(mint) ? await getCachedSellMap(mint).catch(() => null) : null;
  const title = cached
    ? `$${cached.token.symbol} sell map — wump`
    : `Sell map ${mint.slice(0, 6)}… — wump`;
  const description = cached
    ? `${cached.verdict} · Data by Coingecko API`
    : "See where this Solana token's top holders usually take profit, plus KOL dump windows and crowd odds.";

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function TokenPage({
  params,
}: {
  params: Promise<{ mint: string }>;
}) {
  const { mint } = await params;
  const cached = isValidMint(mint) ? await getCachedSellMap(mint).catch(() => null) : null;
  return <TokenMapView mint={mint} initialMap={cached} />;
}
