/** Small brand mark: a 270° dial with a sweeping hand (CSS spin; static for reduced motion). */
export default function DialMark({ size = 28, spin = true }: { size?: number; spin?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path d="M6.1 25.9 A14 14 0 1 1 25.9 25.9" fill="none" stroke="var(--bone)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 2 A14 14 0 0 1 29.5 12.4" fill="none" stroke="var(--tide)" strokeWidth="3.2" />
      <g className={spin ? "spin-slow" : ""} style={{ transformOrigin: "16px 16px" }}>
        <line x1="16" y1="16" x2="16" y2="5" stroke="var(--molten)" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="16" cy="16" r="2.6" fill="var(--ink)" stroke="var(--molten)" strokeWidth="1.6" />
    </svg>
  );
}
