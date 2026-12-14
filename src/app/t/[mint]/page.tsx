import type { Metadata } from "next";
import TokenReportView from "@/components/TokenReportView";
import { isValidMint } from "@/lib/parse-mint";
import { getCachedTokenReport } from "@/lib/token-report";
import { canonical } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mint: string }>;
}): Promise<Metadata> {
  const { mint } = await params;
  const cached = isValidMint(mint) ? await getCachedTokenReport(mint).catch(() => null) : null;
  const title = cached
    ? `$${cached.token.symbol}: when do callers dump? — wump`
    : `${mint.slice(0, 6)}…: when do callers dump? — wump`;
  const description = cached
    ? `${cached.verdict} · Data by Coingecko API`
    : "When the KOLs who called this token usually peaked, plus pump.fun graduation hold odds. Data by Coingecko API.";

  return {
    title,
    description,
    alternates: isValidMint(mint) ? { canonical: canonical(`/t/${mint}`) } : undefined,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "wump",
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
  const cached = isValidMint(mint) ? await getCachedTokenReport(mint).catch(() => null) : null;
  return <TokenReportView mint={mint} initialReport={cached} />;
}
