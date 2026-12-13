import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/db";
import { isValidMint } from "@/lib/parse-mint";
import { computeTokenReport, getCachedTokenReport } from "@/lib/token-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function clientIpHash(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = fwd || req.headers.get("x-real-ip") || "unknown";
  return crypto.createHash("sha256").update(`wump:${ip}`).digest("hex").slice(0, 16);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ mint: string }> },
) {
  const { mint } = await context.params;
  if (!isValidMint(mint)) {
    return NextResponse.json(
      { ok: false, error: "Invalid Solana mint address.", code: "INVALID_MINT" },
      { status: 400 },
    );
  }

  const refresh = req.nextUrl.searchParams.get("refresh") === "1";

  // Serve cached report immediately without consuming rate-limit quota
  if (!refresh) {
    const cached = await getCachedTokenReport(mint);
    if (cached) {
      return NextResponse.json({ ok: true, report: cached, map: cached }, {
        headers: { "Cache-Control": "public, max-age=60, s-maxage=120" },
      });
    }
  }

  // Per-IP rate limit on fresh computes (protects CoinGecko credits)
  const ipHash = clientIpHash(req);
  const rl = await checkRateLimit(`map:${ipHash}`, 20, 3600);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Rate limit reached (20 fresh reports per hour). Try a cached token or check back shortly.",
        code: "RATE_LIMITED",
        resetAt: rl.reset_at,
      },
      {
        status: 429,
        headers: { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": rl.reset_at },
      },
    );
  }

  try {
    const report = await computeTokenReport(mint, { force: refresh, src: "web" });
    if (!report) {
      return NextResponse.json(
        {
          ok: false,
          error: "Token not found on Solana or credit budget temporarily paused.",
          code: "NOT_FOUND",
        },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { ok: true, report, map: report },
      {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=120",
          "X-RateLimit-Remaining": String(rl.remaining),
        },
      },
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to load token",
        code: "INTERNAL_ERROR",
      },
      { status: 500 },
    );
  }
}
