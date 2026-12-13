// CoinGecko credit budget guard for Wump.
// Analyst plan: 1 credit per REST call, 500 req/min.
// Project hard cap: 80,000 credits (target ~50-55k).

export const DEFAULT_CREDIT_CAP = 80_000;
export const REST_CREDIT = 1;

export type BudgetLevel = "ok" | "tight" | "killed";

export function getCreditCap(): number {
  const raw = Number(process.env.WUMP_CREDIT_CAP ?? DEFAULT_CREDIT_CAP);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_CREDIT_CAP;
}

export function budgetLevel(projectCreditsUsed: number, cap = getCreditCap()): BudgetLevel {
  if (projectCreditsUsed >= cap) return "killed";
  if (projectCreditsUsed >= cap * 0.8) return "tight";
  return "ok";
}

export function restAllowed(projectCreditsUsed: number, cap = getCreditCap()): boolean {
  return budgetLevel(projectCreditsUsed, cap) !== "killed";
}
