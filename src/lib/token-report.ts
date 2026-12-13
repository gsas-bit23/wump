import { cgGet, createCallStats, flushCallStats } from "./cg.ts";
import type { PodGradRow } from "./crowd.ts";
import { getCrowdHold } from "./crowd-live.ts";
import { refreshKolTtp, supaSelect, wumpIngest } from "./db.ts";
import { sym } from "./format.ts";
import { getAssetMeta } from "./helius.ts";
import {
  buildKolSummary,
  toPooledCounts,
  type KolProfileRow,
  type RawOutcomeRow,
  type RawShillRow,
} from "./kol-timing.ts";
import { isValidMint } from "./parse-mint.ts";
import type { Candle, TokenMeta, TokenReport } from "./types.ts";
import { buildVerdict } from "./verdict.ts";

export const TOKEN_REPORT_SCHEMA_VERSION = 3; // 3 = K3 caller timing windows + C2 graduation hold odds only
const REPORT_TTL_MS = 20 * 60 * 1000; // 20 minutes

interface CgTokenResponse {
  data?: {
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
      image_url?: string | null;
      price_usd?: string | number | null;
      fdv_usd?: string | number | null;
      market_cap_usd?: string | number | null;
      total_reserve_in_usd?: string | number | null;
      normalized_total_supply?: string | number | null;
      volume_usd?: { h24?: string | number | null };
      launchpad_details?: {
        graduation_percentage?: number | null;
        completed?: boolean | null;
        completed_at?: string | null;
        migrated_destination_pool_address?: string | null;
      } | null;
    };
  };
  included?: Array<{
    id?: string;
    type?: string;
    attributes?: {
      address?: string;
      pool_created_at?: string | null;
      reserve_in_usd?: string | number | null;
      base_token_price_usd?: string | number | null;
      volume_usd?: { h24?: string | number | null };
    };
    relationships?: {
      dex?: { data?: { id?: string } };
      base_token?: { data?: { id?: string } };
    };
  }>;
}

interface CgOhlcvResponse {
  data?: {
    attributes?: {
      ohlcv_list?: Candle[];
    };
  };
}

interface CgPoolResponse {
  data?: {
    relationships?: {
      base_token?: { data?: { id?: string } };
    };
  };
}

/** Resolve a DexScreener / GeckoTerminal pool address to its base token mint if needed. */
export async function resolveToMint(address: string): Promise<string | null> {
  if (!isValidMint(address)) return null;
  const stats = createCallStats();
  // First check if it's already in our cached reports
  const cached = await supaSelect<{ mint: string }>(
    `wump_maps?mint=eq.${encodeURIComponent(address)}&select=mint&limit=1`,
  ).catch(() => []);
  if (cached.length) return address;

  // Check if CoinGecko recognizes it directly as a token
  const tok = await cgGet<CgTokenResponse>(
    `/onchain/networks/solana/tokens/${address}`,
    "resolve_token",
    stats,
  );
  if (tok?.data?.attributes?.address) {
    await flushCallStats("web", stats);
    return tok.data.attributes.address;
  }

  // Otherwise check if it's a pool address
  const pool = await cgGet<CgPoolResponse>(
    `/onchain/networks/solana/pools/${address}`,
    "resolve_pool",
    stats,
  );
  await flushCallStats("web", stats);
  const baseId = pool?.data?.relationships?.base_token?.data?.id;
  if (baseId && baseId.startsWith("solana_")) {
    const mint = baseId.slice("solana_".length);
    if (isValidMint(mint)) return mint;
  }
  return address;
}

// Pooled K3 histogram (all KOLs, resolved calls). Refreshed in-database on demand (throttled to ~1/h), so the
// preview needs no background worker. Cached per server instance for 10 minutes.
let pooledCache: { counts: Float64Array | null; asOf: string | null; at: number } = {
  counts: null,
  asOf: null,
  at: 0,
};

async function getPooledTtp(): Promise<{ counts: Float64Array | null; asOf: string | null }> {
  if (pooledCache.counts && Date.now() - pooledCache.at < 10 * 60 * 1000) return pooledCache;
  const read = () =>
    supaSelect<{ v: { counts?: number[]; asOf?: string }; updated_at: string }>(
      "wump_kv?k=eq.kol_pooled_ttp_hist&select=v,updated_at&limit=1",
    ).catch(() => []);
  let rows = await read();
  if (!rows[0] || Date.now() - Date.parse(rows[0].updated_at) > 60 * 60 * 1000) {
    const r = await refreshKolTtp().catch(() => null);
    if (r?.refreshed) rows = await read();
  }
  const counts = toPooledCounts(rows[0]?.v?.counts);
  pooledCache = { counts, asOf: rows[0]?.v?.asOf ?? rows[0]?.updated_at ?? null, at: Date.now() };
  return pooledCache;
}

function withFreshVerdict(report: TokenReport): TokenReport {
  const { verdict, parts } = buildVerdict({
    kols: report.kols,
    crowd: report.crowd,
  });
  return { ...report, verdict, verdictParts: parts };
}

export async function getCachedTokenReport(mint: string): Promise<TokenReport | null> {
  if (!isValidMint(mint)) return null;
  const rows = await supaSelect<{ payload: TokenReport; expires_at: string }>(
    `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload,expires_at&limit=1`,
  ).catch(() => []);
  if (!rows.length) return null;
  const row = rows[0];
  if (
    row.payload?.schemaVersion === TOKEN_REPORT_SCHEMA_VERSION &&
    Date.parse(row.expires_at) > Date.now()
  ) {
    return withFreshVerdict({ ...row.payload, cached: true });
  }
  return null;
}

export async function computeTokenReport(
  mint: string,
  opts: { force?: boolean; src?: string } = {},
): Promise<TokenReport | null> {
  if (!isValidMint(mint)) return null;
  const t0 = Date.now();
  const src = opts.src ?? "web";

  if (!opts.force) {
    const cached = await getCachedTokenReport(mint);
    if (cached) return cached;
  }

  const stats = createCallStats();
  const heliusCounts: Record<string, number> = {};

  // Step 1: Parallel fetch of CoinGecko token+pools, Helius DAS metadata, KOL shills, POD grad, pooled K3 histogram
  const [tokRes, heliusMeta, shillRows, podGradRows, pooledTtp] = await Promise.all([
    cgGet<CgTokenResponse>(
      `/onchain/networks/solana/tokens/${mint}?include=top_pools`,
      "token_pools",
      stats,
    ),
    getAssetMeta(mint, heliusCounts),
    supaSelect<RawShillRow>(
      `shills?ca=eq.${encodeURIComponent(mint)}&select=id,channel,ts&order=ts.desc&limit=80`,
    ).catch(() => []),
    supaSelect<PodGradRow>(
      `pod_graduations?mint=eq.${encodeURIComponent(mint)}&select=mint,launchpad,graduated_at,ttg_s,p0,mayhem,curve,pool&limit=1`,
    ).catch(() => []),
    getPooledTtp(),
  ]);

  // If budget blocked and we have an expired cached v3 report, serve stale gracefully
  if (stats.budgetBlocked) {
    const stale = await supaSelect<{ payload: TokenReport }>(
      `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload&limit=1`,
    ).catch(() => []);
    if (stale.length && stale[0].payload?.schemaVersion === TOKEN_REPORT_SCHEMA_VERSION) {
      return withFreshVerdict({
        ...stale[0].payload,
        cached: true,
        meta: {
          ...stale[0].payload.meta,
          degradedReason: "Credit budget cap reached; serving cached snapshot",
        },
      });
    }
    return null;
  }

  const tAttrs = tokRes?.data?.attributes;
  if (!tAttrs && !heliusMeta) {
    await flushCallStats(src, stats, heliusCounts);
    return null;
  }

  // Pick highest-liquidity pool
  const includedPools = (tokRes?.included ?? []).filter((x) => x.type === "pool");
  includedPools.sort(
    (a, b) => Number(b.attributes?.reserve_in_usd ?? 0) - Number(a.attributes?.reserve_in_usd ?? 0),
  );
  const topPool = includedPools[0];
  const podGrad = podGradRows[0] ?? null;
  const poolAddress =
    topPool?.attributes?.address ??
    tAttrs?.launchpad_details?.migrated_destination_pool_address ??
    podGrad?.pool ??
    null;

  const priceUsd =
    Number(tAttrs?.price_usd ?? topPool?.attributes?.base_token_price_usd ?? 0) || null;
  const liquidityUsd =
    Number(topPool?.attributes?.reserve_in_usd ?? tAttrs?.total_reserve_in_usd ?? 0) || null;
  const fdvUsd = Number(tAttrs?.fdv_usd ?? 0) || null;
  const marketCapUsd = Number(tAttrs?.market_cap_usd ?? 0) || fdvUsd;
  const totalSupply =
    Number(tAttrs?.normalized_total_supply ?? 0) || heliusMeta?.supply || null;
  const volume24hUsd =
    Number(tAttrs?.volume_usd?.h24 ?? topPool?.attributes?.volume_usd?.h24 ?? 0) || null;
  const graduatedAt =
    podGrad?.graduated_at ??
    (tAttrs?.launchpad_details?.completed ? tAttrs.launchpad_details.completed_at ?? null : null);
  const isPumpfun = Boolean(podGrad || mint.endsWith("pump") || tAttrs?.launchpad_details);

  const token: TokenMeta = {
    mint,
    symbol: sym(tAttrs?.symbol ?? heliusMeta?.symbol),
    name: (tAttrs?.name ?? heliusMeta?.name ?? sym(tAttrs?.symbol)).trim(),
    image: heliusMeta?.image ?? tAttrs?.image_url ?? null,
    priceUsd,
    fdvUsd,
    marketCapUsd,
    liquidityUsd,
    volume24hUsd,
    totalSupply,
    poolAddress,
    poolDex: topPool?.relationships?.dex?.data?.id ?? null,
    poolCreatedAt: topPool?.attributes?.pool_created_at ?? null,
    graduatedAt,
    isPumpfun,
  };

  // Choose OHLCV timeframe based on pool age / recency
  const poolAgeHours = token.poolCreatedAt
    ? Math.max(0, (Date.now() - Date.parse(token.poolCreatedAt)) / 3_600_000)
    : null;
  const ohlcvChoice: { timeframe: "minute" | "hour" | "day"; aggregate: number } =
    poolAgeHours != null && poolAgeHours < 48
      ? { timeframe: "minute", aggregate: 15 }
      : poolAgeHours != null && poolAgeHours < 24 * 14
        ? { timeframe: "hour", aggregate: 1 }
        : { timeframe: "hour", aggregate: 4 };

  // Step 2: Fetch CoinGecko OHLCV candles, KOL profiles/TTP, outcomes, and C2 hold odds in parallel
  const uniqueKolChannels = [...new Set(shillRows.map((s) => s.channel))];
  const shillIds = shillRows.map((s) => s.id);
  const channelIn = uniqueKolChannels.map((c) => encodeURIComponent(c)).join(",");

  const [ohlcvRes, kolProfileRows, kolTtpRows, outcomeRows, crowd] = await Promise.all([
    poolAddress
      ? cgGet<CgOhlcvResponse>(
          `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${ohlcvChoice.timeframe}?aggregate=${ohlcvChoice.aggregate}&limit=168`,
          "ohlcv",
          stats,
        )
      : Promise.resolve(null),
    uniqueKolChannels.length
      ? supaSelect<KolProfileRow>(
          `wump_kol_timing?channel=in.(${channelIn})&select=channel,x_username,x_display_name,x_pfp_url,tg_title,tg_photo_url`,
        ).catch(() => [])
      : Promise.resolve([] as KolProfileRow[]),
    uniqueKolChannels.length
      ? supaSelect<{ channel: string; ttp: number[] }>(
          `wump_kol_ttp?channel=in.(${channelIn})&select=channel,ttp`,
        ).catch(() => [])
      : Promise.resolve([] as { channel: string; ttp: number[] }[]),
    shillIds.length
      ? supaSelect<RawOutcomeRow>(
          `outcomes?shill_id=in.(${shillIds.slice(0, 80).join(",")})&select=shill_id,price_at`,
        ).catch(() => [])
      : Promise.resolve([]),
    getCrowdHold(mint, podGrad, heliusCounts),
  ]);

  // Build candles sorted ascending
  const bars: Candle[] = [...(ohlcvRes?.data?.attributes?.ohlcv_list ?? [])]
    .filter((c) => Array.isArray(c) && c.length >= 6 && Number.isFinite(c[0]) && c[4] > 0)
    .sort((a, b) => a[0] - b[0]);

  // KOL peak-time windows (K3)
  const outcomePriceMap = new Map<number, number>();
  for (const o of outcomeRows) {
    if (o.price_at != null && Number(o.price_at) > 0) {
      outcomePriceMap.set(o.shill_id, Number(o.price_at));
    }
  }
  const kols = buildKolSummary({
    shills: shillRows,
    profiles: new Map(kolProfileRows.map((r) => [r.channel, r])),
    ttpByChannel: new Map(kolTtpRows.map((r) => [r.channel, (r.ttp ?? []).map(Number)])),
    pooled: pooledTtp.counts,
    outcomePriceByShillId: outcomePriceMap,
    candles: bars,
    dataAsOf: pooledTtp.asOf,
  });

  // One-line verdict (K3 timing + C2 hold odds only)
  const { verdict, parts: verdictParts } = buildVerdict({ kols, crowd });

  const computedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + REPORT_TTL_MS).toISOString();
  const heliusTotal = Object.values(heliusCounts).reduce((a, b) => a + b, 0);

  const report: TokenReport = {
    schemaVersion: TOKEN_REPORT_SCHEMA_VERSION,
    mint,
    computedAt,
    expiresAt,
    cached: false,
    token,
    verdict,
    verdictParts,
    kols,
    crowd,
    candles: {
      timeframe: ohlcvChoice.timeframe,
      aggregate: ohlcvChoice.aggregate,
      poolAddress,
      bars,
    },
    meta: {
      creditsUsed: stats.credits,
      heliusCalls: heliusTotal,
      computeMs: Date.now() - t0,
      degradedReason: stats.budgetBlocked ? "Credit cap reached mid-request" : null,
    },
  };

  // Persist report cache and usage counters in parallel (best-effort)
  await Promise.all([
    wumpIngest(
      "wump_maps",
      [
        {
          mint,
          symbol: token.symbol,
          name: token.name,
          image: token.image,
          price_usd: token.priceUsd,
          pool: token.poolAddress,
          verdict,
          payload: report,
          computed_at: computedAt,
          expires_at: expiresAt,
          credits_used: stats.credits,
        },
      ],
      "mint",
    ).catch(() => 0),
    flushCallStats(src, stats, heliusCounts),
  ]);

  return report;
}
