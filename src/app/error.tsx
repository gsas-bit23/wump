"use client";
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.warn("wump page error", error.digest ?? "");
  }, [error]);
  return (
    <div className="mx-auto flex min-h-[70svh] max-w-7xl flex-col justify-center px-4 py-16 sm:px-6">
      <div className="label fade-up text-molten">error · something broke{error.digest ? ` · ${error.digest}` : ""}</div>
      <h1 className="display fade-up mt-4 text-[clamp(3.6rem,13vw,10rem)] leading-[0.85]" style={{ ["--d" as string]: "100ms" }}>
        Dial <span className="serif text-molten">jammed.</span>
      </h1>
      <p className="fade-up mt-6 max-w-md text-dust" style={{ ["--d" as string]: "250ms" }}>
        A data source didn&apos;t answer in time. Nothing is lost. Try again in a moment.
      </p>
      <div className="fade-up mt-8 flex flex-wrap gap-3" style={{ ["--d" as string]: "350ms" }}>
        <button type="button" onClick={() => reset()} className="btn btn-volt px-5 py-3 text-xs">
          Try again <span className="arr">→</span>
        </button>
        <Link href="/" className="btn btn-ghost px-5 py-3 text-xs">
          Back home
        </Link>
      </div>
    </div>
  );
}
