// Server-side Supabase REST + RPC helper (uses anon key for SELECTs and WUMP_INGEST_SECRET for guarded RPCs).

function getConfig() {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const ingestSecret = process.env.WUMP_INGEST_SECRET;
  if (!url || !anon) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_ANON_KEY");
  }
  return { url: url.replace(/\/$/, ""), anon, ingestSecret: ingestSecret ?? "" };
}

export async function supaSelect<T = Record<string, unknown>>(
  path: string,
  revalidateSeconds = 0,
): Promise<T[]> {
  const { url, anon } = getConfig();
  const r = await fetch(`${url}/rest/v1/${path}`, {
    headers: {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      accept: "application/json",
    },
    ...(revalidateSeconds > 0 ? { next: { revalidate: revalidateSeconds } } : { cache: "no-store" }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Supabase SELECT ${path.split("?")[0]} failed (${r.status}): ${body.slice(0, 180)}`);
  }
  return (await r.json()) as T[];
}

export async function supaRpc<T = unknown>(fn: string, body: Record<string, unknown> = {}): Promise<T> {
  const { url, anon } = getConfig();
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`Supabase RPC ${fn} failed (${r.status}): ${text.slice(0, 180)}`);
  }
  const text = await r.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function wumpIngest(
  tbl:
    | "wump_maps"
    | "wump_wallet_habits"
    | "wump_backtest_rows"
    | "wump_backtest_summary"
    | "wump_kv"
    | "wump_crowd_features",
  rows: Record<string, unknown>[],
  conflict?: string,
): Promise<number> {
  const { ingestSecret } = getConfig();
  if (!ingestSecret || !rows.length) return 0;
  return (await supaRpc<number>("wump_ingest", {
    secret: ingestSecret,
    tbl,
    rows,
    conflict: conflict ?? null,
  })) ?? 0;
}

export async function wumpUsageAdd(
  src: string,
  rest: number,
  restBy: Record<string, number>,
  helius: Record<string, number>,
  credits: number,
): Promise<void> {
  const { ingestSecret } = getConfig();
  if (!ingestSecret) return;
  if (rest === 0 && credits === 0 && Object.keys(helius).length === 0) return;
  await supaRpc("wump_usage_add", {
    secret: ingestSecret,
    p_src: src,
    p_rest: rest,
    p_rest_by: restBy,
    p_helius: helius,
    p_credits: credits,
  }).catch(() => {});
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  reset_at: string;
}

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSec: number,
): Promise<RateLimitResult> {
  const { ingestSecret } = getConfig();
  if (!ingestSecret) {
    return { allowed: true, count: 0, remaining: limit, reset_at: new Date(Date.now() + windowSec * 1000).toISOString() };
  }
  try {
    return await supaRpc<RateLimitResult>("wump_rate_limit_check", {
      secret: ingestSecret,
      p_key: key,
      p_limit: limit,
      p_window_sec: windowSec,
    });
  } catch {
    // Fail open only if Supabase RPC has a transient glitch
    return { allowed: true, count: 0, remaining: limit, reset_at: new Date(Date.now() + windowSec * 1000).toISOString() };
  }
}

let cachedCreditsTotal = { value: 0, fetchedAt: 0 };

export async function getProjectCreditsUsed(force = false): Promise<number> {
  const now = Date.now();
  if (!force && now - cachedCreditsTotal.fetchedAt < 30_000) {
    return cachedCreditsTotal.value;
  }
  try {
    const rows = await supaSelect<{ credits: number }>("wump_usage?select=credits");
    const total = rows.reduce((acc, r) => acc + Number(r.credits || 0), 0);
    cachedCreditsTotal = { value: total, fetchedAt: now };
    return total;
  } catch {
    return cachedCreditsTotal.value;
  }
}

export function bumpLocalCreditsCache(delta: number) {
  cachedCreditsTotal.value += delta;
}

export async function getDbSize(): Promise<{ db_bytes: number; db_mb: number } | null> {
  try {
    return await supaRpc<{ db_bytes: number; db_mb: number }>("wump_db_size");
  } catch {
    return null;
  }
}

/** Throttled in-DB rebuild of wump_kol_ttp + wump_kv['kol_pooled_ttp_hist'] (no-op if refreshed < 55 min ago). */
export async function refreshKolTtp(minAgeSec = 3300): Promise<{ refreshed: boolean; nCalls?: number; nKols?: number } | null> {
  const { ingestSecret } = getConfig();
  if (!ingestSecret) return null;
  return supaRpc("wump_refresh_kol_ttp", { secret: ingestSecret, p_min_age_sec: minAgeSec });
}
