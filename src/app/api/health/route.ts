import { NextResponse } from "next/server";
import { budgetLevel, getCreditCap } from "@/lib/budget";
import { getDbSize, getProjectCreditsUsed, supaSelect } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [creditsUsed, dbSize, reports] = await Promise.all([
    getProjectCreditsUsed(true),
    getDbSize(),
    supaSelect<{ mint: string }>("wump_maps?select=mint&limit=100").catch(() => []),
  ]);

  const cap = getCreditCap();
  return NextResponse.json({
    ok: true,
    service: "wump",
    creditsUsed,
    creditCap: cap,
    budgetLevel: budgetLevel(creditsUsed, cap),
    dbSize,
    cachedReportsSampled: reports.length,
    attribution: "Data by Coingecko API",
  });
}
