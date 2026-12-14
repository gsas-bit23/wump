import Link from "next/link";
import KineticTitle from "@/components/motion/KineticTitle";
import DialMark from "@/components/DialMark";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70svh] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6">
      <div className="label fade-up flex items-center gap-3 text-molten">
        <DialMark size={22} /> error 404 · off the dial
      </div>
      <KineticTitle className="display mt-4 text-[clamp(4rem,16vw,12rem)] leading-[0.82]" lines={[{ text: "Nothing" }, { text: "here.", className: "text-molten" }]} />
      <p className="fade-up mt-6 max-w-md text-dust" style={{ ["--d" as string]: "400ms" }}>
        This page dumped before you got here. Paste a token on the home page instead.
      </p>
      <div className="fade-up mt-8 flex flex-wrap gap-3" style={{ ["--d" as string]: "500ms" }}>
        <Link href="/" className="btn btn-volt px-5 py-3 text-xs">
          Back home <span className="arr">→</span>
        </Link>
        <Link href="/track" className="btn btn-ghost px-5 py-3 text-xs">
          Track record
        </Link>
      </div>
    </div>
  );
}
