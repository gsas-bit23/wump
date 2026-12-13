// Server-side Solana RPC + DAS via Helius (metadata/logos + owner/program filtering).

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

function heliusRpcUrl(): string | null {
  const key = process.env.HELIUS_API_KEY;
  if (!key) return null;
  return `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`;
}

async function rpc<T = unknown>(
  method: string,
  params: unknown,
  heliusCounts?: Record<string, number>,
  timeoutMs = 10_000,
  retries = 0,
): Promise<T | null> {
  const url = heliusRpcUrl();
  if (!url) return null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (heliusCounts) heliusCounts[method] = (heliusCounts[method] ?? 0) + 1;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const j = (await res.json()) as { result?: T; error?: unknown };
        if (!j.error) return j.result ?? null;
      } else if (res.status !== 429 && res.status < 500) {
        return null;
      }
    } catch {
      // retry below
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  return null;
}

/** Shape of a Helius getTransactionsForAddress page (transactionDetails: "full", encoding: "json"). */
export interface HeliusTxPage<T> {
  data: T[];
  paginationToken?: string | null;
}

/**
 * Helius getTransactionsForAddress (Developer plan+). Returns null on any RPC failure so callers can say "no data".
 * Credits: ~10 per page (counted in heliusCounts under the method name).
 */
export async function getTransactionsForAddress<T = unknown>(
  address: string,
  opts: Record<string, unknown>,
  heliusCounts?: Record<string, number>,
): Promise<HeliusTxPage<T> | null> {
  return rpc<HeliusTxPage<T>>(
    "getTransactionsForAddress",
    [address, { transactionDetails: "full", encoding: "json", maxSupportedTransactionVersion: 1, ...opts }],
    heliusCounts,
    20_000,
    2,
  );
}

/** Follows paginationToken until exhausted (or maxPages). Returns null if any page fails. */
export async function getAllTransactionsForAddress<T = unknown>(
  address: string,
  opts: Record<string, unknown>,
  heliusCounts?: Record<string, number>,
  maxPages = 20,
): Promise<T[] | null> {
  const out: T[] = [];
  let token: string | null | undefined;
  for (let page = 0; page < maxPages; page++) {
    const r = await getTransactionsForAddress<T>(
      address,
      { ...opts, ...(token ? { paginationToken: token } : {}) },
      heliusCounts,
    );
    if (!r || !Array.isArray(r.data)) return null;
    out.push(...r.data);
    token = r.paginationToken;
    if (!token || !r.data.length) return out;
  }
  return null; // too many pages -> treat as no data rather than a truncated feature set
}

export interface HeliusAssetMeta {
  name: string | null;
  symbol: string | null;
  image: string | null;
  supply: number | null;
  decimals: number | null;
}

/** Helius DAS getAsset for reliable Solana token metadata & creator-uploaded logo URI. */
export async function getAssetMeta(
  mint: string,
  heliusCounts?: Record<string, number>,
): Promise<HeliusAssetMeta | null> {
  const res = await rpc<{
    content?: {
      metadata?: { name?: string; symbol?: string };
      links?: { image?: string };
      files?: { cdn_uri?: string; uri?: string }[];
    };
    token_info?: { supply?: number; decimals?: number };
  }>("getAsset", { id: mint, displayOptions: { showFungible: true } }, heliusCounts, 8_000);
  if (!res) return null;

  const meta = res.content?.metadata;
  const img =
    res.content?.links?.image ??
    res.content?.files?.[0]?.cdn_uri ??
    res.content?.files?.[0]?.uri ??
    null;
  const decimals = res.token_info?.decimals ?? null;
  const rawSupply = res.token_info?.supply ?? null;
  const supply =
    rawSupply != null && decimals != null ? rawSupply / Math.pow(10, decimals) : null;

  return {
    name: meta?.name?.trim() || null,
    symbol: meta?.symbol?.trim() || null,
    image: img?.trim() || null,
    supply,
    decimals,
  };
}

/**
 * Filter out non-EOA / program-owned accounts (AMM vaults, bonding curves, PDAs, smart contract escrows).
 * Returns a Set of addresses confirmed to be program-owned (owner !== System Program && executable/data).
 */
export async function findProgramOwnedAccounts(
  addresses: string[],
  heliusCounts?: Record<string, number>,
): Promise<Set<string>> {
  const nonWallet = new Set<string>();
  if (!addresses.length) return nonWallet;

  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    const res = await rpc<{
      value: ({ owner: string; executable?: boolean; space?: number } | null)[];
    }>(
      "getMultipleAccounts",
      [chunk, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" }],
      heliusCounts,
      8_000,
    );
    if (!res?.value) continue;
    res.value.forEach((acct, idx) => {
      if (!acct) return;
      // Normal Solana trader wallets are owned by System Program (11111...1111) and not executable
      if (acct.executable || acct.owner !== SYSTEM_PROGRAM) {
        nonWallet.add(chunk[idx]);
      }
    });
  }
  return nonWallet;
}
