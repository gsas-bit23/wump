import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/db";
import { parseMintInput } from "@/lib/parse-mint";
import { computeSellMap, getCachedSellMap, resolveToMint } from "@/lib/sell-map";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MCP_INFO = {
  name: "wump-mcp",
  version: "1.0.0",
  description:
    "Free read-only Solana holder exit-habit analytics (past exit habits of today's top holders, KOL past-call patterns, pump.fun graduation history). Historical — not a prediction. Data by Coingecko API.",
};

const TOOLS = [
  {
    name: "sell_map",
    description:
      "Inspect where a Solana token's current top holders took profit on past tokens (their own history), plus tracked KOL past-call timing patterns and pump.fun graduation history. Descriptive historical patterns only — not a prediction or financial advice. Accepts a Solana mint address or pump.fun/DexScreener/GMGN URL. Data by Coingecko API.",
    inputSchema: {
      type: "object",
      properties: {
        mint: {
          type: "string",
          description: "Solana token mint address (base58) or pump.fun / DexScreener / GMGN URL",
        },
      },
      required: ["mint"],
    },
  },
];

function ipHash(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = fwd || req.headers.get("x-real-ip") || "unknown";
  return crypto.createHash("sha256").update(`wump-mcp:${ip}`).digest("hex").slice(0, 16);
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    protocol: "MCP Streamable HTTP (JSON-RPC 2.0 over POST)",
    server: MCP_INFO,
    tools: TOOLS,
    rateLimit: "15 uncached maps/hour per IP (cached reads up to 60/hour). Free, no API key required.",
    attribution: "Data by Coingecko API (https://www.coingecko.com/en/api)",
  });
}

export async function POST(req: NextRequest) {
  let body: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400 },
    );
  }

  const id = body.id ?? null;
  const method = body.method ?? "";

  if (method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2025-03-26",
        capabilities: { tools: {} },
        serverInfo: MCP_INFO,
      },
    });
  }

  if (method === "notifications/initialized" || method === "ping") {
    return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "tools/list") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: { tools: TOOLS },
    });
  }

  if (method === "tools/call") {
    const toolName = String(body.params?.name ?? "");
    const args = (body.params?.arguments ?? {}) as Record<string, unknown>;
    if (toolName !== "sell_map") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Unknown tool: ${toolName}` },
      });
    }

    const rawMint = String(args.mint ?? "").trim();
    const parsed = parseMintInput(rawMint);
    if (!parsed) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: "Invalid Solana mint or token URL." }],
        },
      });
    }

    const hash = ipHash(req);
    const totalRl = await checkRateLimit(`mcp-all:${hash}`, 60, 3600);
    if (!totalRl.allowed) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: `Rate limit reached. Resets at ${totalRl.reset_at}.` }],
        },
      });
    }

    const mint = parsed.kind === "mint" ? parsed.address : await resolveToMint(parsed.address);
    if (!mint) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: "Could not resolve token mint on Solana." }],
        },
      });
    }

    let map = await getCachedSellMap(mint);
    if (!map) {
      const freshRl = await checkRateLimit(`mcp-fresh:${hash}`, 15, 3600);
      if (!freshRl.allowed) {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: `Fresh map rate limit reached (15/hr). Resets at ${freshRl.reset_at}.` }],
          },
        });
      }
      map = await computeSellMap(mint, { src: "mcp" });
    }

    if (!map) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: "Token not found on Solana or credit budget temporarily paused." }],
        },
      });
    }

    const compact = {
      mint: map.mint,
      symbol: map.token.symbol,
      name: map.token.name,
      priceUsd: map.token.priceUsd,
      liquidityUsd: map.token.liquidityUsd,
      verdict: map.verdict,
      walls: map.whales.walls.map((w) => ({
        centerPriceUsd: w.centerPriceUsd,
        pctFromCurrent: w.pctFromCurrent,
        inSellZone: w.inSellZone,
        supplyPct: w.supplyPct,
        valueUsd: w.valueUsd,
        liquidityRatio: w.liquidityRatio,
        whaleCount: w.whaleCount,
        weightedHabitMult: w.weightedHabitMult,
      })),
      kols: {
        recent7dCalls: map.kols.recent7dCalls,
        totalCallsAllTime: map.kols.totalCallsAllTime,
        headlineMin: map.kols.headlineMin,
        headlinePeakRet: map.kols.headlinePeakRet,
        headlineRet24h: map.kols.headlineRet24h,
      },
      crowd: map.crowd.applicable
        ? {
            ageBucket: map.crowd.ageBucket,
            mcapBucket: map.crowd.mcapBucket,
            heldPct: map.crowd.heldPct,
            sampleSize: map.crowd.n,
          }
        : null,
      computedAt: map.computedAt,
      cached: map.cached,
      disclaimer: "Historical pattern — not a prediction or financial advice.",
      attribution: "Data by Coingecko API (https://www.coingecko.com/en/api)",
    };

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(compact, null, 2) }],
      },
    });
  }

  return NextResponse.json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}
