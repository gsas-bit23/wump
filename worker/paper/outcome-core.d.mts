// Types for the verbatim copy of HitShit's outcome-core.mjs (see worker/paper/README.md for provenance).
export type Candle = [number, number, number, number, number, number];
export interface OutcomeResult {
  status: "ok" | "no_data" | "late_data" | "pending";
  price_at?: number;
  ret_1h?: number;
  ret_24h?: number;
  peak_ret?: number;
  dump_ret?: number;
  time_to_peak_min?: number;
}
export interface PoolRef { address: string; reserve?: number; created?: string | null }
export const HIT_PEAK: number;
export const HIT_FLOOR: number;
export const LATE_SEC: number;
export function computeOutcome(candles: Candle[], tSec: number, intervalSec: number, nowSec?: number): OutcomeResult;
export function pickPool(pools: PoolRef[], tSec: number): string | null;
