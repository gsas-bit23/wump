export default function CgBadge({ className = "" }: { className?: string }) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-mute transition hover:text-lime ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#8dc63f" />
        <circle cx="12" cy="12" r="7.5" fill="#fff" />
        <circle cx="14" cy="10" r="2.4" fill="#1b1b1b" />
      </svg>
      Data by Coingecko API
    </a>
  );
}
