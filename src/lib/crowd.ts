import type { CrowdOdds } from "./types";

export interface RawCrowdOddsRow {
  age_bucket: string;
  mcap_bucket: string;
  n: number;
  held_count: number;
  held_pct: number;
  med_ret: number | null;
  p25_ret: number | null;
  p75_ret: number | null;
}

export const FRESH_GRAD_MAX_HOURS = 48;

export function classifyAgeBucket(ageHours: number): "0-1h" | "1-6h" | "6-48h" | null {
  if (!Number.isFinite(ageHours) || ageHours < 0 || ageHours > FRESH_GRAD_MAX_HOURS) return null;
  if (ageHours < 1) return "0-1h";
  if (ageHours < 6) return "1-6h";
  return "6-48h";
}

export function classifyMcapBucket(mcapUsd: number | null | undefined): string {
  if (mcapUsd == null || !Number.isFinite(mcapUsd) || mcapUsd <= 0) return "all";
  if (mcapUsd < 30_000) return "<30k";
  if (mcapUsd < 60_000) return "30k-60k";
  if (mcapUsd < 150_000) return "60k-150k";
  return ">150k";
}

export function computeCrowdOdds(params: {
  isPumpfun: boolean;
  graduatedAt: string | null;
  mcapUsd: number | null;
  rows: RawCrowdOddsRow[];
  nowMs?: number;
}): CrowdOdds {
  const { isPumpfun, graduatedAt, mcapUsd, rows, nowMs = Date.now() } = params;

  if (!isPumpfun || !graduatedAt) {
    return {
      applicable: false,
      reason: "Only applies to pump.fun graduates under 48h old",
      graduatedAt: null,
      ageHours: null,
      ageBucket: null,
      mcapBucket: null,
      n: 0,
      heldCount: 0,
      heldPct: 0,
      medRet: null,
      p25Ret: null,
      p75Ret: null,
    };
  }

  const gradMs = Date.parse(graduatedAt);
  if (!Number.isFinite(gradMs)) {
    return {
      applicable: false,
      reason: "Unknown graduation timestamp",
      graduatedAt: null,
      ageHours: null,
      ageBucket: null,
      mcapBucket: null,
      n: 0,
      heldCount: 0,
      heldPct: 0,
      medRet: null,
      p25Ret: null,
      p75Ret: null,
    };
  }

  const ageHours = Math.max(0, (nowMs - gradMs) / 3_600_000);
  const ageBucket = classifyAgeBucket(ageHours);
  if (!ageBucket) {
    return {
      applicable: false,
      reason: `Graduated ${Math.round(ageHours)}h ago (>48h window)`,
      graduatedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      ageBucket: null,
      mcapBucket: null,
      n: 0,
      heldCount: 0,
      heldPct: 0,
      medRet: null,
      p25Ret: null,
      p75Ret: null,
    };
  }

  const mcapBucket = classifyMcapBucket(mcapUsd);
  const exact = rows.find((r) => r.age_bucket === ageBucket && r.mcap_bucket === mcapBucket && Number(r.n) >= 20);
  const fallback = rows.find((r) => r.age_bucket === ageBucket && r.mcap_bucket === "all");
  const pick = exact ?? fallback;

  if (!pick) {
    return {
      applicable: false,
      reason: "No cohort stats available",
      graduatedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      ageBucket,
      mcapBucket,
      n: 0,
      heldCount: 0,
      heldPct: 0,
      medRet: null,
      p25Ret: null,
      p75Ret: null,
    };
  }

  return {
    applicable: true,
    graduatedAt,
    ageHours: Math.round(ageHours * 10) / 10,
    ageBucket: pick.age_bucket,
    mcapBucket: pick.mcap_bucket,
    n: Number(pick.n),
    heldCount: Number(pick.held_count),
    heldPct: Number(pick.held_pct),
    medRet: pick.med_ret != null ? Number(pick.med_ret) : null,
    p25Ret: pick.p25_ret != null ? Number(pick.p25_ret) : null,
    p75Ret: pick.p75_ret != null ? Number(pick.p75_ret) : null,
  };
}
