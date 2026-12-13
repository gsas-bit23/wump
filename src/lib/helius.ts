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
): Promise<T | null> {
  const url = heliusRpcUrl();
  if (!url) return null;
  if (heliusCounts) heliusCounts[method] = (heliusCounts[method] ?? 0) + 1;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: T; error?: unknown };
    if (j.error) return null;
    return j.result ?? null;
  } catch {
    return null;
  }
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
