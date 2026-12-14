import DialMark from "@/components/DialMark";

/** Route-level loading state (server pages fetch live data): a spinning dial + scan line. */
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-[100svh] max-w-7xl flex-col items-center justify-center gap-6 px-4" role="status" aria-live="polite">
      <div className="scale-[2.2]">
        <DialMark size={40} />
      </div>
      <div className="label mt-4">reading live data…</div>
      <div className="relative h-[2px] w-56 overflow-hidden bg-ink-3" aria-hidden="true">
        <span className="scan-bar absolute inset-y-0 left-0 block w-1/3 bg-molten" />
      </div>
    </div>
  );
}
