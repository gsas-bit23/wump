import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/db";
import { parseMintInput } from "@/lib/parse-mint";
import { computeTokenReport, getCachedTokenReport, resolveToMint } from "@/lib/token-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MCP_INFO = {
  name: "wump-mcp",
  version: "1.0.0",
  description:
    "Free read-only Solana token report: when the KOLs who called a token usually saw their calls peak (K3 per-caller timing windows), pump.fun graduation 1 h hold odds (C2 LOW/MED/HIGH), and live CoinGecko market stats. Data by Coingecko API.",
};

const TOOLS = [
  {
    name: "token_report",
    description:
      "For a Solana token: (1) each tracked Telegram KOL who called it and the window after posting in which that KOL's past calls usually peaked (K3 timing only; tested on 4,544 held-out calls: 57% vs 45% for a same-width all-KOL window, 1.25x); (2) for pump.fun graduates in the POD feed, the odds it held its graduation price 1 h later, judged at graduation, as LOW/MED/HIGH (C2 Brier skill +16% TEST, +17% CONFIRM); (3) live price, market cap, liquidity, 24 h volume, and pool/DEX from CoinGecko. Accepts a mint or pump.fun/DexScreener/GMGN URL. Not financial advice. Data by Coingecko API.",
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
    rateLimit: "15 uncached reports/hour per IP (cached reads up to 60/hour). Free, no API key required.",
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
    if (toolName !== "token_report") {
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

    let report = await getCachedTokenReport(mint);
    if (!report) {
      const freshRl = await checkRateLimit(`mcp-fresh:${hash}`, 15, 3600);
      if (!freshRl.allowed) {
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: `Fresh report rate limit reached (15/hr). Resets at ${freshRl.reset_at}.` }],
          },
        });
      }
      report = await computeTokenReport(mint, { src: "mcp" });
    }

    if (!report) {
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
      mint: report.mint,
      symbol: report.token.symbol,
      name: report.token.name,
      market: {
        priceUsd: report.token.priceUsd,
        marketCapUsd: report.token.marketCapUsd,
        liquidityUsd: report.token.liquidityUsd,
        volume24hUsd: report.token.volume24hUsd,
        poolDex: report.token.poolDex,
        poolAddress: report.token.poolAddress,
      },
      verdict: report.verdict,
      callers: {
        totalCallsAllTime: report.kols.totalCallsAllTime,
        recent7dCalls: report.kols.recent7dCalls,
        windows: report.kols.signals.map((k) => ({
          kol: k.displayName,
          channel: k.channel,
          calledAt: k.shillTs,
          pastCallsPeakedMinutesAfterPosting: [Math.round(k.windowStartMin), Math.round(k.windowEndMin)],
          windowSource:
            k.source === "kol"
              ? `this KOL's ${k.nHistory} resolved calls (shrunk toward all KOLs)`
              : "all-KOL window (fewer than 10 resolved calls)",
          windowStatus: k.windowStatus,
        })),
        allKolWindowMinutes: report.kols.pooledWindow
          ? [Math.round(report.kols.pooledWindow.startMin), Math.round(report.kols.pooledWindow.endMin)]
          : null,
      },
      holdOdds:
        report.crowd.status === "ok"
          ? {
              bucket: report.crowd.bucket,
              meaning: "odds the token held its graduation price 1 h after graduation, judged at graduation",
              graduatedAt: report.crowd.graduatedAt,
              outcomeAlreadyHappened: report.crowd.outcomeWindowPassed,
            }
          : { bucket: null, reason: report.crowd.reason ?? "no data" },
      computedAt: report.computedAt,
      cached: report.cached,
      method: "https://wump.vercel.app/docs (pre-registered results at /accuracy)",
      disclaimer: "Past patterns, not financial advice.",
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
