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
    "Free read-only Solana token report: when the KOLs who called a token usually saw their calls peak (per-caller timing windows), pump.fun graduation hold odds (LOW/MED/HIGH), and descriptive top-holder cost-basis facts. Data by Coingecko API.",
};

const TOOLS = [
  {
    name: "token_report",
    description:
      "For a Solana token: (1) each tracked Telegram KOL who called it and the window after posting in which that KOL's past calls usually peaked (timing only; tested on 4,544 held-out calls: 57% vs 45% for a same-width all-KOL window); (2) for pump.fun graduates in the POD feed, the odds it held its graduation price 1 h later, judged at graduation, as LOW/MED/HIGH (Brier skill +16% on held-out graduations); (3) descriptive facts about today's top holders (underwater count, cost basis, past exit multiples; not a prediction of where they sell). Accepts a mint or pump.fun/DexScreener/GMGN URL. Not financial advice. Data by Coingecko API.",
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
    // "sell_map" kept as an unlisted alias for early clients
    if (toolName !== "token_report" && toolName !== "sell_map") {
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
      marketCapUsd: map.token.marketCapUsd,
      verdict: map.verdict,
      callers: {
        totalCallsAllTime: map.kols.totalCallsAllTime,
        recent7dCalls: map.kols.recent7dCalls,
        windows: map.kols.signals.map((k) => ({
          kol: k.displayName,
          channel: k.channel,
          calledAt: k.shillTs,
          pastCallsPeakedMinutesAfterPosting: [Math.round(k.windowStartMin), Math.round(k.windowEndMin)],
          windowSource: k.source === "kol" ? `this KOL's ${k.nHistory} resolved calls (shrunk toward all KOLs)` : "all-KOL window (fewer than 10 resolved calls)",
          windowStatus: k.windowStatus,
        })),
        allKolWindowMinutes: map.kols.pooledWindow
          ? [Math.round(map.kols.pooledWindow.startMin), Math.round(map.kols.pooledWindow.endMin)]
          : null,
      },
      holdOdds:
        map.crowd.status === "ok"
          ? {
              bucket: map.crowd.bucket,
              meaning: "odds the token held its graduation price 1 h after graduation, judged at graduation",
              graduatedAt: map.crowd.graduatedAt,
              outcomeAlreadyHappened: map.crowd.outcomeWindowPassed,
            }
          : { bucket: null, reason: map.crowd.reason ?? "no data" },
      holders: map.whales.history,
      computedAt: map.computedAt,
      cached: map.cached,
      method: "https://wump.vercel.app/docs (pre-registered results at /accuracy)",
      disclaimer: "Past patterns, not financial advice. Holder exit levels were tested and did not predict sells (0.8x random).",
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
