import { NextResponse } from "next/server";
import { budgetLevel, getCreditCap } from "@/lib/budget";
import { getDbSize, getProjectCreditsUsed, supaSelect } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [creditsUsed, dbSize, maps, bt] = await Promise.all([
    getProjectCreditsUsed(true),
    getDbSize(),
    supaSelect<{ mint: string }>("wump_maps?select=mint&limit=100").catch(() => []),
    supaSelect<{ run_id: string; computed_at: string }>(
      "wump_backtest_summary?select=run_id,computed_at&order=computed_at.desc&limit=1",
    ).catch(() => []),
  ]);

  const cap = getCreditCap();
  return NextResponse.json({
    ok: true,
    service: "wump",
    creditsUsed,
    creditCap: cap,
    budgetLevel: budgetLevel(creditsUsed, cap),
    dbSize,
    cachedMapsSampled: maps.length,
    latestBacktest: bt[0] ?? null,
    attribution: "Data by Coingecko API",
  });
}
