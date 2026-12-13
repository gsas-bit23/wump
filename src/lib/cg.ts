// Server-side CoinGecko Analyst REST client with concurrency cap, RPM guard, and project credit budget guard.
import { getCreditCap, restAllowed, REST_CREDIT } from "./budget.ts";
import { bumpLocalCreditsCache, getProjectCreditsUsed, wumpUsageAdd } from "./db.ts";

const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const MAX_CONCURRENCY = 6;
const MAX_PER_MIN = 300; // Analyst key allows 500 req/min

let inflight = 0;
const recentCalls: number[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface CgCallStats {
  credits: number;
  byKey: Record<string, number>;
  budgetBlocked: boolean;
}

export function createCallStats(): CgCallStats {
  return { credits: 0, byKey: {}, budgetBlocked: false };
}

export async function flushCallStats(src: string, stats: CgCallStats, heliusCounts: Record<string, number> = {}) {
  const hasCg = stats.credits > 0;
  const hasHelius = Object.keys(heliusCounts).length > 0;
  if (!hasCg && !hasHelius) return;
  await wumpUsageAdd(src, stats.credits, stats.byKey, heliusCounts, stats.credits);
}

export async function cgGet<T = unknown>(
  path: string,
  key: string,
  stats?: CgCallStats,
): Promise<T | null> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    throw new Error("COINGECKO_API_KEY is not configured");
  }

  // Enforce project credit cap
  const used = await getProjectCreditsUsed();
  if (!restAllowed(used, getCreditCap())) {
    if (stats) stats.budgetBlocked = true;
    return null;
  }

  while (inflight >= MAX_CONCURRENCY) await sleep(35);
  for (;;) {
    const now = Date.now();
    while (recentCalls.length && recentCalls[0] < now - 60_000) recentCalls.shift();
    if (recentCalls.length < MAX_PER_MIN) break;
    await sleep(250);
  }

  inflight++;
  recentCalls.push(Date.now());
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (stats) {
        stats.credits += REST_CREDIT;
        stats.byKey[key] = (stats.byKey[key] ?? 0) + 1;
      }
      bumpLocalCreditsCache(REST_CREDIT);

      const res = await fetch(`${CG_BASE}${path}`, {
        headers: {
          "x-cg-pro-api-key": apiKey,
          accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(16_000),
      }).catch(() => null);

      if (!res) continue;
      if (res.status === 429) {
        await sleep(1800 * (attempt + 1));
        continue;
      }
      if (res.status === 404 || res.status === 400) return null;
      if (!res.ok) continue;
      return (await res.json()) as T;
    }
    return null;
  } finally {
    inflight--;
  }
}

export async function cgGetKeyStatus(): Promise<{
  current_total_monthly_calls: number;
  current_remaining_monthly_calls: number;
  monthly_call_credit: number;
} | null> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) return null;
  const r = await fetch(`${CG_BASE}/key`, {
    headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  if (!r || !r.ok) return null;
  return (await r.json()) as {
    current_total_monthly_calls: number;
    current_remaining_monthly_calls: number;
    monthly_call_credit: number;
  };
}
