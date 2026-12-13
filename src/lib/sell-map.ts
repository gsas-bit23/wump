import { cgGet, createCallStats, flushCallStats } from "./cg.ts";
import type { PodGradRow } from "./crowd.ts";
import { getCrowdHold } from "./crowd-live.ts";
import { refreshKolTtp, supaSelect, wumpIngest } from "./db.ts";
import { sym } from "./format.ts";
import { findProgramOwnedAccounts, getAssetMeta } from "./helius.ts";
import {
  buildKolSummary,
  toPooledCounts,
  type KolProfileRow,
  type RawOutcomeRow,
  type RawShillRow,
} from "./kol-timing.ts";
import { isValidMint } from "./parse-mint.ts";
import type { Candle, SellMap, TokenMeta, WalletHabit } from "./types.ts";
import { buildVerdict } from "./verdict.ts";
import {
  clusterSellWalls,
  computeWalletHabit,
  DEFAULT_POPULATION_PRIOR_MULT,
  describeHolders,
  projectWhales,
  shrinkHabitMultiple,
  type HolderInput,
  type RawWalletTokenStat,
} from "./whales.ts";

export const SELL_MAP_SCHEMA_VERSION = 2; // 2 = K3 KOL windows + C2 hold odds + descriptive holders
const MAP_TTL_MS = 20 * 60 * 1000; // 20 minutes
const WALLET_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days
const MAX_WALLETS_TO_PROFILE = 22;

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

interface CgTopHoldersResponse {
  data?: {
    attributes?: {
      holders?: Array<{
        rank?: number;
        address?: string;
        label?: string | null;
        amount?: string | number | null;
        percentage?: string | number | null;
        value?: string | number | null;
        average_buy_price_usd?: string | number | null;
        unrealized_pnl_percentage?: string | number | null;
      }>;
    };
  };
}

interface CgTopTradersResponse {
  data?: {
    attributes?: {
      traders?: Array<{
        address?: string;
        label?: string | null;
        token_balance?: string | number | null;
        average_buy_price_usd?: string | number | null;
        unrealized_pnl_usd?: string | number | null;
        total_buy_usd?: string | number | null;
      }>;
    };
  };
}

interface CgWalletPnlResponse {
  data?: {
    attributes?: {
      total_tokens?: number;
      token_stats?: RawWalletTokenStat[];
    };
  };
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

interface CachedHabitRow {
  wallet: string;
  total_tokens: number;
  n_evaluated: number;
  n_closed: number;
  n_wins: number;
  med_exit_mult: number | null;
  tp_med_mult: number | null;
  tp_p25: number | null;
  tp_p75: number | null;
  win_rate: number | null;
  rides_to_zero_rate: number | null;
  expires_at: string;
}

/** Resolve a DexScreener / GeckoTerminal pool address to its base token mint if needed. */
export async function resolveToMint(address: string): Promise<string | null> {
  if (!isValidMint(address)) return null;
  const stats = createCallStats();
  // First check if it's already in our cached maps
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

let cachedPopulationPrior = { value: DEFAULT_POPULATION_PRIOR_MULT, at: 0 };

async function getPopulationPriorMult(): Promise<number> {
  const now = Date.now();
  if (now - cachedPopulationPrior.at < 10 * 60 * 1000) return cachedPopulationPrior.value;
  try {
    const rows = await supaSelect<{ tp_med_mult: number }>(
      "wump_wallet_habits?select=tp_med_mult&n_wins=gte.3&tp_med_mult=not.is.null&limit=500",
    );
    const vals = rows
      .map((r) => Number(r.tp_med_mult))
      .filter((v) => Number.isFinite(v) && v >= 1.05 && v <= 20)
      .sort((a, b) => a - b);
    if (vals.length >= 15) {
      const med = vals[Math.floor(vals.length / 2)];
      cachedPopulationPrior = { value: Math.round(med * 100) / 100, at: now };
      return cachedPopulationPrior.value;
    }
  } catch {
    // use default
  }
  return cachedPopulationPrior.value;
}

// Pooled K3 histogram (all KOLs, resolved calls). Refreshed in-database on demand (throttled to ~1/h), so the
// preview needs no background worker. Cached per server instance for 10 minutes.
let pooledCache: { counts: Float64Array | null; asOf: string | null; at: number } = { counts: null, asOf: null, at: 0 };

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

function withFreshVerdict(map: SellMap): SellMap {
  const { verdict, parts } = buildVerdict({
    kols: map.kols,
    crowd: map.crowd,
    history: map.whales.history,
  });
  return { ...map, verdict, verdictParts: parts };
}

export async function getCachedSellMap(mint: string): Promise<SellMap | null> {
  if (!isValidMint(mint)) return null;
  const rows = await supaSelect<{ payload: SellMap; expires_at: string }>(
    `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload,expires_at&limit=1`,
  ).catch(() => []);
  if (!rows.length) return null;
  const row = rows[0];
  if (row.payload?.schemaVersion === SELL_MAP_SCHEMA_VERSION && Date.parse(row.expires_at) > Date.now()) {
    return withFreshVerdict({ ...row.payload, cached: true });
  }
  return null;
}

export async function computeSellMap(
  mint: string,
  opts: { force?: boolean; src?: string } = {},
): Promise<SellMap | null> {
  if (!isValidMint(mint)) return null;
  const t0 = Date.now();
  const src = opts.src ?? "web";

  if (!opts.force) {
    const cached = await getCachedSellMap(mint);
    if (cached) return cached;
  }

  const stats = createCallStats();
  const heliusCounts: Record<string, number> = {};

  // Step 1: Parallel fetch of token+pools, top_holders, Helius DAS metadata, KOL shills, POD grad, priors
  const [
    tokRes,
    holdersRes,
    heliusMeta,
    shillRows,
    podGradRows,
    pooledTtp,
    popPriorMult,
  ] = await Promise.all([
    cgGet<CgTokenResponse>(
      `/onchain/networks/solana/tokens/${mint}?include=top_pools`,
      "token_pools",
      stats,
    ),
    cgGet<CgTopHoldersResponse>(
      `/onchain/networks/solana/tokens/${mint}/top_holders?holders=40&include_pnl_details=true`,
      "top_holders",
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
    getPopulationPriorMult(),
  ]);

  // If budget blocked and we have an expired cached map, serve stale gracefully
  if (stats.budgetBlocked) {
    const stale = await supaSelect<{ payload: SellMap }>(
      `wump_maps?mint=eq.${encodeURIComponent(mint)}&select=payload&limit=1`,
    ).catch(() => []);
    if (stale.length && stale[0].payload?.schemaVersion === SELL_MAP_SCHEMA_VERSION) {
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
  const volume24hUsd = Number(tAttrs?.volume_usd?.h24 ?? topPool?.attributes?.volume_usd?.h24 ?? 0) || null;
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

  // Step 2: Filter top holders (drop null avg_buy = LP/CEX/program; supplement with top_traders if < 6)
  const rawHolders = holdersRes?.data?.attributes?.holders ?? [];
  const totalScanned = rawHolders.length;
  let noAvgBuyCount = 0;

  interface CandidateHolder {
    rank: number;
    wallet: string;
    label: string | null;
    source: "top_holders" | "top_traders";
    balance: number;
    supplyPct: number;
    valueUsd: number;
    avgBuyPriceUsd: number;
    unrealizedPnlPct: number | null;
  }

  const candidates: CandidateHolder[] = [];
  const seenWallets = new Set<string>();

  for (const h of rawHolders) {
    const wallet = h.address ?? "";
    const avgBuy = Number(h.average_buy_price_usd ?? 0);
    if (!wallet || !Number.isFinite(avgBuy) || avgBuy <= 0) {
      noAvgBuyCount++;
      continue;
    }
    if (seenWallets.has(wallet)) continue;
    seenWallets.add(wallet);
    const balance = Number(h.amount ?? 0);
    const supplyPct = Number(h.percentage ?? 0);
    const valueUsd = Number(h.value ?? 0) || (priceUsd ? balance * priceUsd : 0);
    const upnl = h.unrealized_pnl_percentage != null ? Number(h.unrealized_pnl_percentage) : null;
    if (!(valueUsd > 0)) continue;
    candidates.push({
      rank: Number(h.rank ?? candidates.length + 1),
      wallet,
      label: h.label ?? null,
      source: "top_holders",
      balance,
      supplyPct,
      valueUsd,
      avgBuyPriceUsd: avgBuy,
      unrealizedPnlPct: Number.isFinite(upnl as number) ? upnl : null,
    });
  }

  // Supplement mid-caps where top_holders are mostly CEX/LP with active holding top_traders
  if (candidates.length < 6 && priceUsd && priceUsd > 0) {
    const tradersRes = await cgGet<CgTopTradersResponse>(
      `/onchain/networks/solana/tokens/${mint}/top_traders?traders=50&sort=unrealized_pnl_usd_desc&include_address_label=true`,
      "top_traders",
      stats,
    );
    const traders = tradersRes?.data?.attributes?.traders ?? [];
    for (const tr of traders) {
      const wallet = tr.address ?? "";
      const bal = Number(tr.token_balance ?? 0);
      const avgBuy = Number(tr.average_buy_price_usd ?? 0);
      if (!wallet || seenWallets.has(wallet) || !(bal > 0) || !(avgBuy > 0)) continue;
      seenWallets.add(wallet);
      const val = bal * priceUsd;
      if (val < 50) continue;
      const pct = totalSupply && totalSupply > 0 ? (bal / totalSupply) * 100 : 0;
      candidates.push({
        rank: candidates.length + 1,
        wallet,
        label: tr.label ?? null,
        source: "top_traders",
        balance: bal,
        supplyPct: pct,
        valueUsd: val,
        avgBuyPriceUsd: avgBuy,
        unrealizedPnlPct: avgBuy > 0 ? ((priceUsd - avgBuy) / avgBuy) * 100 : null,
      });
    }
  }

  // Filter program-owned/vault accounts via Helius getMultipleAccounts (1 RPC call)
  const programOwned = await findProgramOwnedAccounts(
    candidates.map((c) => c.wallet),
    heliusCounts,
  );
  const filteredCandidates = candidates.filter((c) => !programOwned.has(c.wallet));
  const programOrPoolCount = candidates.length - filteredCandidates.length;

  // Profile top N candidates by USD value
  const toProfile = filteredCandidates
    .sort((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, MAX_WALLETS_TO_PROFILE);

  // Step 3: Fetch cached wallet habits from Supabase + missing ones from CoinGecko
  const habitsMap = new Map<string, WalletHabit>();
  const nowIso = new Date().toISOString();
  if (toProfile.length) {
    const inList = toProfile.map((c) => c.wallet).join(",");
    const cachedRows = await supaSelect<CachedHabitRow>(
      `wump_wallet_habits?wallet=in.(${inList})&expires_at=gt.${encodeURIComponent(nowIso)}&select=*`,
    ).catch(() => []);
    for (const r of cachedRows) {
      const { effectiveMult, usedPrior } = shrinkHabitMultiple(
        r.tp_med_mult != null ? Number(r.tp_med_mult) : null,
        Number(r.n_wins ?? 0),
        r.med_exit_mult != null ? Number(r.med_exit_mult) : null,
        Number(r.n_closed ?? 0),
        popPriorMult,
      );
      habitsMap.set(r.wallet, {
        wallet: r.wallet,
        totalTokens: Number(r.total_tokens ?? 0),
        nEvaluated: Number(r.n_evaluated ?? 0),
        nClosed: Number(r.n_closed ?? 0),
        nWins: Number(r.n_wins ?? 0),
        medExitMult: r.med_exit_mult != null ? Number(r.med_exit_mult) : null,
        tpMedMult: r.tp_med_mult != null ? Number(r.tp_med_mult) : null,
        tpP25: r.tp_p25 != null ? Number(r.tp_p25) : null,
        tpP75: r.tp_p75 != null ? Number(r.tp_p75) : null,
        effectiveMult,
        usedPrior,
        winRate: r.win_rate != null ? Number(r.win_rate) : null,
        ridesToZeroRate: r.rides_to_zero_rate != null ? Number(r.rides_to_zero_rate) : null,
        cached: true,
      });
    }
  }

  const missingWallets = toProfile.filter((c) => !habitsMap.has(c.wallet));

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

  // Fetch missing wallet PnLs + OHLCV candles + KOL timing rows in parallel
  const uniqueKolChannels = [...new Set(shillRows.map((s) => s.channel))];
  const shillIds = shillRows.map((s) => s.id);

  const channelIn = uniqueKolChannels.map((c) => encodeURIComponent(c)).join(",");
  const crowdPromise = getCrowdHold(mint, podGrad, heliusCounts);
  const [ohlcvRes, kolProfileRows, kolTtpRows, outcomeRows, ...pnlResults] = await Promise.all([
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
    ...missingWallets.map((c) =>
      cgGet<CgWalletPnlResponse>(
        `/onchain/wallets/${c.wallet}/pnl?networks=solana&sort=total_buy_usd_desc&per_page=100`,
        "wallet_pnl",
        stats,
      ).then((res) => ({ wallet: c.wallet, res })),
    ),
  ]);

  // Process newly fetched wallet habits & upsert to Supabase (7d cache)
  const habitsToUpsert: Record<string, unknown>[] = [];
  const walletExpIso = new Date(Date.now() + WALLET_TTL_MS).toISOString();

  for (const item of pnlResults) {
    const attrs = item.res?.data?.attributes;
    const habit = computeWalletHabit(
      item.wallet,
      attrs?.token_stats ?? [],
      Number(attrs?.total_tokens ?? 0),
      mint,
      popPriorMult,
    );
    habitsMap.set(item.wallet, habit);
    habitsToUpsert.push({
      wallet: habit.wallet,
      total_tokens: habit.totalTokens,
      n_evaluated: habit.nEvaluated,
      n_closed: habit.nClosed,
      n_wins: habit.nWins,
      med_exit_mult: habit.medExitMult,
      tp_med_mult: habit.tpMedMult,
      tp_p25: habit.tpP25,
      tp_p75: habit.tpP75,
      win_rate: habit.winRate,
      rides_to_zero_rate: habit.ridesToZeroRate,
      updated_at: nowIso,
      expires_at: walletExpIso,
    });
  }

  // Build whale projections + clustered sell walls
  const holderInputs: HolderInput[] = toProfile.map((c) => ({
    ...c,
    habit:
      habitsMap.get(c.wallet) ??
      computeWalletHabit(c.wallet, [], 0, mint, popPriorMult),
  }));

  const currentPrice = priceUsd ?? 0;
  const projections = projectWhales(holderInputs, currentPrice);
  const { walls, nextWall } = clusterSellWalls(projections, currentPrice, liquidityUsd);

  const coveredSupplyPct =
    Math.round(projections.reduce((s, p) => s + p.supplyPct, 0) * 100) / 100;
  const coveredValueUsd =
    Math.round(projections.reduce((s, p) => s + p.valueUsd, 0) * 100) / 100;
  const inSellZoneSupplyPct =
    Math.round(
      projections.filter((p) => p.inSellZone).reduce((s, p) => s + p.supplyPct, 0) * 100,
    ) / 100;
  const inSellZoneValueUsd =
    Math.round(
      projections.filter((p) => p.inSellZone).reduce((s, p) => s + p.valueUsd, 0) * 100,
    ) / 100;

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

  // Crowd hold odds (C2) for pump.fun graduates in the POD feed; otherwise "no data"
  const crowd = await crowdPromise;

  // Descriptive holder facts
  const history = describeHolders(projections, currentPrice);

  // Build one-line verdict
  const { verdict, parts: verdictParts } = buildVerdict({ kols, crowd, history });

  const computedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + MAP_TTL_MS).toISOString();
  const heliusTotal = Object.values(heliusCounts).reduce((a, b) => a + b, 0);

  const sellMap: SellMap = {
    schemaVersion: SELL_MAP_SCHEMA_VERSION,
    mint,
    computedAt,
    expiresAt,
    cached: false,
    token,
    verdict,
    verdictParts,
    whales: {
      totalScanned,
      filteredOut: noAvgBuyCount + programOrPoolCount,
      filteredReasons: {
        noAvgBuy: noAvgBuyCount,
        programOrPool: programOrPoolCount,
      },
      analyzedCount: projections.length,
      coveredSupplyPct,
      coveredValueUsd,
      inSellZoneSupplyPct,
      inSellZoneValueUsd,
      nextWall,
      walls,
      holders: projections,
      populationPriorMult: popPriorMult,
      history,
    },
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

  // Persist wallet habits, sell map cache, and usage counters in parallel (best-effort)
  await Promise.all([
    habitsToUpsert.length
      ? wumpIngest("wump_wallet_habits", habitsToUpsert, "wallet").catch(() => 0)
      : Promise.resolve(0),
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
          payload: sellMap,
          computed_at: computedAt,
          expires_at: expiresAt,
          credits_used: stats.credits,
        },
      ],
      "mint",
    ).catch(() => 0),
    flushCallStats(src, stats, heliusCounts),
  ]);

  return sellMap;
}
