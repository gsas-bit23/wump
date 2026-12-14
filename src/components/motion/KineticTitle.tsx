/** Server-rendered kinetic headline: each line clips, each character rises (pure CSS — paints before hydration). */
export default function KineticTitle({
  lines,
  className = "",
  delayMs = 0,
  as: Tag = "h1",
}: {
  lines: { text: string; className?: string }[];
  className?: string;
  delayMs?: number;
  as?: "h1" | "h2" | "p";
}) {
  let i = 0;
  return (
    <Tag className={className} aria-label={lines.map((l) => l.text).join(" ")}>
      {lines.map((l, li) => (
        <span key={li} className={`kt-line ${l.className ?? ""}`} aria-hidden="true">
          {l.text.split(" ").map((word, wi) => (
            <span key={wi} className="inline-block whitespace-nowrap">
              {wi > 0 ? <span className="inline-block w-[0.22em]" /> : null}
              {[...word].map((ch, ci) => {
                const idx = i++;
                return (
                  <span key={ci} className="kt-char" style={{ ["--i" as string]: idx, ["--d" as string]: `${delayMs + li * 90}ms` }}>
                    {ch}
                  </span>
                );
              })}
            </span>
          ))}
        </span>
      ))}
    </Tag>
  );
}
