"use client";
import { useState } from "react";
import { proxyImg } from "@/lib/format";

function hashHue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

/** Static round token or KOL avatar served through /api/img with deterministic fallback. */
export function TokenLogo({
  image,
  mint,
  symbol,
  size = 40,
  ringClass = "ring-gold/60",
}: {
  image: string | null | undefined;
  mint: string;
  symbol?: string | null;
  size?: number;
  ringClass?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = proxyImg(image, Math.max(64, size * 2), mint, symbol);
  const hue = hashHue(mint);

  if (failedUrl !== src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={symbol ? `$${symbol}` : ""}
        width={size}
        height={size}
        onError={() => setFailedUrl(src)}
        className={`shrink-0 rounded-full bg-panel2 object-cover ring-2 ${ringClass}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white ring-2 ${ringClass}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, hsl(${hue} 82% 56%), hsl(${(hue + 56) % 360} 76% 38%))`,
      }}
    >
      {(symbol || "?").slice(0, 3).toUpperCase()}
    </span>
  );
}
