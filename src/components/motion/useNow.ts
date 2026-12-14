"use client";
import { useSyncExternalStore } from "react";

// Shared wall clock for "… ago" labels. The server render (and hydration) uses a fixed timestamp, so the text matches
// and React doesn't throw a hydration mismatch (#418) when a minute boundary passes between SSR and hydration;
// right after hydration the client switches to the live clock and ticks every 30 s.
let now = Date.now();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(cb: () => void) {
  subs.add(cb);
  now = Date.now();
  if (!timer)
    timer = setInterval(() => {
      now = Date.now();
      subs.forEach((f) => f());
    }, 30_000);
  return () => {
    subs.delete(cb);
    if (!subs.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

export function useNow(serverNowMs: number): number {
  return useSyncExternalStore(subscribe, () => now, () => serverNowMs);
}
