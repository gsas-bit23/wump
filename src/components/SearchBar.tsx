"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { parseMintInput } from "@/lib/parse-mint";

export default function SearchBar({
  initialValue = "",
  compact = false,
}: {
  initialValue?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    setError(null);

    const parsed = parseMintInput(raw);
    if (!parsed) {
      setError("Paste a Solana mint or a pump.fun / DexScreener / GMGN / GeckoTerminal link.");
      return;
    }

    if (parsed.kind === "mint") {
      setBusy(true);
      router.push(`/t/${parsed.address}`);
      return;
    }

    // Resolve pool/pair links server-side to base token mint
    setBusy(true);
    try {
      const r = await fetch(`/api/resolve?q=${encodeURIComponent(raw)}`);
      const j = (await r.json()) as { ok?: boolean; mint?: string; error?: string };
      if (!r.ok || !j.ok || !j.mint) {
        setError(j.error || "Could not resolve that link to a Solana token.");
        setBusy(false);
        return;
      }
      router.push(`/t/${j.mint}`);
    } catch {
      setError("Network error while resolving link.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="w-full">
      <div
        className={`flex items-center gap-2 rounded-2xl border border-line bg-navy/90 shadow-lg shadow-black/30 ring-1 ring-white/5 transition focus-within:border-lime/70 focus-within:ring-lime/30 ${
          compact ? "p-1.5" : "p-2 sm:p-2.5"
        }`}
      >
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Paste Solana mint, pump.fun, DexScreener, or GMGN link..."
          aria-label="Solana token mint or URL"
          spellCheck={false}
          autoComplete="off"
          className={`num min-w-0 flex-1 bg-transparent px-3 text-fg placeholder:font-sans placeholder:text-mute/75 focus:outline-none ${
            compact ? "py-1.5 text-sm" : "py-2.5 text-sm sm:text-base"
          }`}
        />
        <button
          type="submit"
          disabled={busy || !query.trim()}
          className={`shrink-0 cursor-pointer rounded-xl bg-lime font-extrabold text-bg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 ${
            compact ? "px-4 py-2 text-xs sm:text-sm" : "px-5 py-2.5 text-sm sm:px-6 sm:text-base"
          }`}
        >
          {busy ? "Loading..." : "Map habits"}
        </button>
      </div>
      {error && (
        <p className="mt-2 text-left text-xs font-medium text-pink" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
