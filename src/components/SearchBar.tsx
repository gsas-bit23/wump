"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { parseMintInput } from "@/lib/parse-mint";

export default function SearchBar({
  initialValue = "",
  compact = false,
  label = "Check a Solana token",
}: {
  initialValue?: string;
  compact?: boolean;
  /** Accessible name of the search landmark (must be unique when a page has two search bars). */
  label?: string;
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
    <form onSubmit={onSubmit} className="w-full" role="search" aria-label={label}>
      <div
        className={`group relative flex items-stretch border border-rule bg-ink-2 transition-colors focus-within:border-bone/60 ${
          compact ? "rounded-[2px]" : "rounded-[3px]"
        }`}
      >
        <span aria-hidden="true" className={`label hidden shrink-0 items-center border-r border-rule px-3 text-molten sm:flex ${compact ? "text-[10px]" : ""}`}>
          {compact ? "mint" : "paste"}
        </span>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (error) setError(null);
          }}
          placeholder={compact ? "Another token: mint or link…" : "Solana mint, pump.fun, DexScreener or GMGN link…"}
          aria-label="Solana token mint or URL"
          spellCheck={false}
          autoComplete="off"
          className={`num min-w-0 flex-1 bg-transparent px-3 text-bone placeholder:font-sans placeholder:text-dust/80 focus:outline-none ${
            compact ? "py-2.5 text-sm" : "py-4 text-[15px] sm:py-5 sm:text-base"
          }`}
        />
        <button
          type="submit"
          disabled={busy || !query.trim()}
          data-cursor="check"
          className={`btn btn-volt shrink-0 ${compact ? "px-4 text-[11px]" : "px-5 text-xs sm:px-7 sm:text-sm"}`}
        >
          {busy ? "Reading…" : "Check"}
          <span className="arr" aria-hidden="true">
            →
          </span>
        </button>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px] origin-left scale-x-0 bg-molten transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] group-focus-within:scale-x-100"
        />
        {busy ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px] overflow-hidden">
            <span className="scan-bar block h-full w-1/3 bg-volt" />
          </span>
        ) : null}
      </div>
      {error && (
        <p className="mt-2 text-left font-mono text-xs font-medium text-molten" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
