const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_IN_TEXT_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;

export interface ParsedMintInput {
  address: string;
  kind: "mint" | "pool_or_mint";
  source: string;
}

/**
 * Extract a Solana mint (or DEX pool address) from raw mint text or popular Solana URLs:
 * pump.fun, dexscreener, gmgn.ai, geckoterminal, coingecko, birdeye, solscan, jup.ag, axiom, photon.
 */
export function parseMintInput(raw: string): ParsedMintInput | null {
  const s = (raw ?? "").trim();
  if (!s) return null;

  // Direct base58 address
  if (BASE58_RE.test(s)) {
    return { address: s, kind: "mint", source: "raw" };
  }

  // Try parsing as URL (prepend https:// if user pasted pump.fun/coin/... without scheme)
  let url: URL | null = null;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    url = null;
  }

  if (url) {
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const segs = url.pathname.split("/").filter(Boolean);

    // pump.fun/coin/{mint} or pump.fun/{mint}
    if (host === "pump.fun" || host.endsWith(".pump.fun")) {
      const m = segs.find((seg) => BASE58_RE.test(seg));
      if (m) return { address: m, kind: "mint", source: "pump.fun" };
    }

    // dexscreener.com/solana/{pairOrMint}
    if (host === "dexscreener.com" || host.endsWith(".dexscreener.com")) {
      const m = segs.find((seg) => BASE58_RE.test(seg));
      if (m) return { address: m, kind: "pool_or_mint", source: "dexscreener" };
    }

    // geckoterminal.com/solana/pools/{pool} or /tokens/{mint}
    if (host === "geckoterminal.com" || host.endsWith(".geckoterminal.com")) {
      const m = segs.find((seg) => BASE58_RE.test(seg));
      if (m) {
        const isPool = segs.includes("pools");
        return { address: m, kind: isPool ? "pool_or_mint" : "mint", source: "geckoterminal" };
      }
    }

    // gmgn.ai/sol/token/{mint} (may have prefix like s_..._{mint})
    if (host === "gmgn.ai" || host.endsWith(".gmgn.ai")) {
      for (const seg of segs) {
        if (BASE58_RE.test(seg)) return { address: seg, kind: "mint", source: "gmgn" };
        const parts = seg.split("_");
        const tail = parts[parts.length - 1];
        if (tail && BASE58_RE.test(tail)) return { address: tail, kind: "mint", source: "gmgn" };
      }
    }

    // solscan.io/token/{mint}, birdeye.so/token/{mint}, coingecko.com, jup.ag/swap/SOL-{mint}
    if (
      host.includes("solscan") ||
      host.includes("birdeye") ||
      host.includes("coingecko") ||
      host.includes("jup.ag") ||
      host.includes("axiom") ||
      host.includes("photon")
    ) {
      for (const seg of segs) {
        if (BASE58_RE.test(seg)) return { address: seg, kind: "mint", source: host };
        for (const piece of seg.split(/[-_]/)) {
          if (BASE58_RE.test(piece)) return { address: piece, kind: "mint", source: host };
        }
      }
      for (const [, val] of url.searchParams.entries()) {
        if (BASE58_RE.test(val)) return { address: val, kind: "mint", source: host };
      }
    }
  }

  // Fallback: extract any base58 token from pasted text
  const matches = s.match(BASE58_IN_TEXT_RE);
  if (matches && matches.length > 0) {
    // Prefer addresses ending in "pump" or longest valid base58
    const preferred = matches.find((m) => m.endsWith("pump")) ?? matches[0];
    return { address: preferred, kind: "pool_or_mint", source: "text" };
  }

  return null;
}

export function isValidMint(s: string): boolean {
  return BASE58_RE.test(s);
}
