// Crowd C2 display logic (pure). The model lives in crowd-model.ts (research port, passed TEST + CONFIRM).
import type { CrowdHold, HoldBucket } from "./types.ts";
import { c2HighConfidence } from "./selective.ts";

export const CROWD_MODEL_VERSION = "c2-v1 (L2 logit, lambda=10, n=2308)";

/**
 * Display buckets for P(price 1 h after graduation > graduation price).
 * Chosen from the CONFIRM calibration deciles (results/crowd_CONFIRM.json): deciles with mean prediction < 0.18
 * held 11% of the time, 0.18-0.40 held 20%, >= 0.40 held 51%. Display choice only - the tested claim is Brier/AUC.
 */
export const HOLD_LOW_BELOW = 0.18;
export const HOLD_HIGH_FROM = 0.4;

export function holdBucket(p: number): HoldBucket {
  if (!(p >= HOLD_LOW_BELOW)) return "low";
  return p >= HOLD_HIGH_FROM ? "high" : "medium";
}

export const HOLD_LABEL: Record<HoldBucket, string> = { low: "LOW", medium: "MED", high: "HIGH" };

export interface PodGradRow {
  mint: string;
  launchpad: string | null;
  graduated_at: string | null;
  ttg_s: number | null;
  p0: number | null;
  mayhem: boolean | null;
  curve: string | null;
  pool: string | null;
}

/** Whether the C2 model applies to this POD row (it was trained on pump.fun graduations with a known p0). */
export function c2Eligibility(pod: PodGradRow | null): { ok: true } | { ok: false; status: CrowdHold["status"]; reason: string } {
  if (!pod) return { ok: false, status: "no_data", reason: "Not in the POD pump.fun graduation feed" };
  if (pod.launchpad && pod.launchpad !== "pumpfun") return { ok: false, status: "not_applicable", reason: "Model covers pump.fun graduates only" };
  if (!pod.graduated_at || !Number.isFinite(Date.parse(pod.graduated_at))) return { ok: false, status: "no_data", reason: "Graduation time unknown" };
  if (!(Number(pod.p0) > 0)) return { ok: false, status: "no_data", reason: "Graduation price unknown" };
  if (!pod.curve) return { ok: false, status: "no_data", reason: "Bonding curve unknown" };
  return { ok: true };
}

export function crowdHold(params: {
  status: CrowdHold["status"];
  reason?: string | null;
  prob?: number | null;
  graduatedAt?: string | null;
  cached?: boolean;
  nowMs?: number;
}): CrowdHold {
  const { status, reason = null, prob = null, graduatedAt = null, cached = false, nowMs = Date.now() } = params;
  const gradMs = graduatedAt ? Date.parse(graduatedAt) : NaN;
  const minutes = Number.isFinite(gradMs) ? Math.max(0, Math.round((nowMs - gradMs) / 60_000)) : null;
  return {
    status,
    reason,
    bucket: status === "ok" && prob != null && Number.isFinite(prob) ? holdBucket(prob) : null,
    graduatedAt: Number.isFinite(gradMs) ? graduatedAt : null,
    minutesSinceGraduation: minutes,
    outcomeWindowPassed: minutes != null && minutes > 60,
    highConfidence: status === "ok" && c2HighConfidence(prob),
    modelVersion: status === "ok" ? CROWD_MODEL_VERSION : null,
    cached,
  };
}
