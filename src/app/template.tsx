/** Route transition: re-mounts on every navigation, so the CSS shutter + content rise replay (no JS needed, no LCP delay). */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className="route-shutter pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-molten" />
      <div className="route-enter">{children}</div>
    </>
  );
}
