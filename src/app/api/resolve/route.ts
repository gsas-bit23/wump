import { NextRequest, NextResponse } from "next/server";
import { parseMintInput } from "@/lib/parse-mint";
import { resolveToMint } from "@/lib/token-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const parsed = parseMintInput(q);
  if (!parsed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Paste a valid Solana mint address or a pump.fun / DexScreener / GMGN / GeckoTerminal link.",
      },
      { status: 400 },
    );
  }

  if (parsed.kind === "mint") {
    return NextResponse.json({ ok: true, mint: parsed.address, source: parsed.source });
  }

  const mint = await resolveToMint(parsed.address);
  if (!mint) {
    return NextResponse.json(
      { ok: false, error: "Could not resolve that link to a Solana token mint." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true, mint, source: parsed.source });
}
