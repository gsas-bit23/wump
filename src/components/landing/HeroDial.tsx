"use client";
import DumpDial from "@/components/dial/DumpDial";

export default function HeroDial({ window: w }: { window: { startMin: number; endMin: number } | null }) {
  return (
    <DumpDial
      mode="loop"
      window={w}
      ariaLabel="Animated Dump Dial: a hand sweeps the 24 hours after a call through the band where half of all real KOL call peaks landed"
    />
  );
}
