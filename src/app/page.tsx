import Link from "next/link";
import SearchBar from "@/components/SearchBar";
import { TokenLogo } from "@/components/WumpMascot";
import CgBadge from "@/components/CgBadge";
import KineticTitle from "@/components/motion/KineticTitle";
import CountUp from "@/components/motion/CountUp";
import Magnetic from "@/components/motion/Magnetic";
import { Reveal, RevealItem } from "@/components/motion/Reveal";
import HeroDial from "@/components/landing/HeroDial";
import HeroFx from "@/components/landing/HeroFx";
import Story from "@/components/landing/Story";
import ProofBars from "@/components/landing/ProofBars";
import ScrollCue from "@/components/landing/ScrollCue";
import HoldGauge from "@/components/dial/HoldGauge";
import { supaSelect } from "@/lib/db";
import { fmtPrice } from "@/lib/format";
import { getLandingDial, getLandingLive } from "@/lib/landing";
import { TOKEN_REPORT_SCHEMA_VERSION } from "@/lib/token-report";
import R from "@/data/method-results.json";

export const dynamic = "force-dynamic";

/** Pre-registered selective (★) results, TEST split — verbatim from SELECTIVE-RESULTS (research 2d58777), also quoted on /docs#hc. */
const HC = {
  k3: { hit: 0.641, base: 0.517, n: 1057 },
  c2: { held: 0.724, all: 0.301, n: 105 },
};

interface SampleCard {
  mint: string;
  symbol: string;
  name: string;
  tag: string;
  image: string | null;
  priceUsd: number | null;
  verdict: string | null;
}

const FALLBACK_SAMPLES: SampleCard[] = [
  { mint: "GW7rmNW8sKYTAcdDGLjKKo3g5dx94VZCLmcK9wfQ3pix", symbol: "PIXIE", name: "Pixie", tag: "KOL called", image: null, priceUsd: null, verdict: "Tap to see caller windows" },
  { mint: "FxBFT1ZkhUBpimBhj7rxNyJkxA68wxKQin5Cr4zVpump", symbol: "MMM", name: "Fresh grad", tag: "Fresh grad", image: null, priceUsd: null, verdict: "Tap to see hold odds" },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter", tag: "Mid-cap", image: null, priceUsd: null, verdict: "Tap to see live chart & stats" },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT", name: "Popcat", tag: "Memecoin", image: null, priceUsd: null, verdict: "Tap to see caller windows" },
];

async function getSamples(): Promise<SampleCard[]> {
  const [kvRows, mapRows] = await Promise.all([
    supaSelect<{ v: { samples?: { mint: string; tag: string }[] } }>("wump_kv?k=eq.featured_samples&select=v&limit=1", 60).catch(() => []),
    supaSelect<{ mint: string; symbol: string | null; name: string | null; image: string | null; price_usd: number | null; verdict: string | null; sv: string | null }>(
      "wump_maps?select=mint,symbol,name,image,price_usd,verdict,sv:payload->>schemaVersion&order=computed_at.desc&limit=40",
    ).catch(() => []),
  ]);
  const currentSv = String(TOKEN_REPORT_SCHEMA_VERSION);
  const mapByMint = new Map(mapRows.map((m) => [m.mint, m.sv === currentSv ? m : { ...m, verdict: null }]));
  const featured = kvRows[0]?.v?.samples;
  if (featured && featured.length > 0) {
    return featured.slice(0, 4).map((f) => {
      const m = mapByMint.get(f.mint);
      return {
        mint: f.mint,
        symbol: m?.symbol || "TOKEN",
        name: m?.name || f.tag,
        tag: f.tag,
        image: m?.image ?? null,
        priceUsd: m?.price_usd ?? null,
        verdict: m?.verdict ?? "Tap to see caller windows & hold odds",
      };
    });
  }
  return FALLBACK_SAMPLES.map((f) => {
    const m = mapByMint.get(f.mint);
    return m ? { ...f, symbol: m.symbol || f.symbol, name: m.name || f.name, image: m.image, priceUsd: m.price_usd, verdict: m.verdict || f.verdict } : f;
  });
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export default async function HomePage() {
  const [samples, dial, live] = await Promise.all([getSamples(), getLandingDial(), getLandingLive()]);
  const k3 = R.kol.test;
  const k3c = R.kol.confirm;
  const c2 = R.crowd.test;
  const obs = R.crowd.displayBuckets.confirmObserved;
  const startedLabel = live?.startedAt
    ? new Date(live.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : null;

  const facts = [
    `${k3.nCalls.toLocaleString("en-US")} held-out calls`,
    `caller windows ${pct(k3.hit)} vs generic ${pct(k3.hitPooled)}`,
    `confirmed ${k3c.lift.toFixed(2)}× on ${k3c.nCalls.toLocaleString("en-US")} later calls`,
    `hold odds +${(c2.bss * 100).toFixed(1)}% Brier skill`,
    "pre-registered",
    live ? `${live.logged.toLocaleString("en-US")} live predictions logged${startedLabel ? ` since ${startedLabel}` : ""}` : "live forward test on /track",
  ];

  return (
    <div className="relative">
      {/* ───────────── HERO ───────────── */}
      <section className="relative isolate overflow-hidden border-b border-rule">
        <HeroFx />
        <div className="mx-auto grid min-h-[calc(100svh-53px)] max-w-7xl items-center gap-6 px-4 pb-10 pt-8 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:pb-14">
          <div className="relative z-10">
            <div className="label fade-up flex items-center gap-2 text-dust" style={{ ["--d" as string]: "80ms" }}>
              <span className="live-dot inline-block h-1.5 w-1.5 bg-molten" />
              Solana · KOL calls · pump.fun
            </div>
            <KineticTitle
              className="display mt-4 text-[clamp(3.6rem,15.5vw,8.6rem)] text-bone"
              lines={[{ text: "Know when" }, { text: "callers" }, { text: "dump.", className: "text-molten" }]}
              delayMs={120}
            />
            <p className="fade-up mt-5 max-w-md text-base leading-relaxed text-dust sm:text-lg" style={{ ["--d" as string]: "520ms" }}>
              Paste a token. See when the people who called it usually <span className="serif text-bone">cashed out</span>, and whether a fresh pump.fun launch
              tends to <span className="serif text-bone">hold</span>.
            </p>
            <div className="fade-up mt-7 max-w-xl" style={{ ["--d" as string]: "640ms" }}>
              <SearchBar />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="label">Free · no wallet · no login</span>
                <CgBadge />
              </div>
            </div>
            <div className="fade-up mt-10 hidden lg:block" style={{ ["--d" as string]: "900ms" }}>
              <ScrollCue />
            </div>
          </div>
          <div className="fade-up relative z-10 mx-auto w-full max-w-[520px] lg:max-w-none" style={{ ["--d" as string]: "300ms" }}>
            <HeroDial window={dial?.window ?? null} />
            {dial ? (
              <p className="label -mt-2 text-center leading-relaxed">
                <span className="text-tide">■</span> half of {dial.nCalls.toLocaleString("en-US")} real call peaks landed in this band
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* ───────────── FACT MARQUEE (real numbers only) ───────────── */}
      <div className="overflow-hidden border-b border-rule bg-volt py-3 text-ink" aria-label="Key results">
        <div className="marquee">
          {[0, 1].map((k) => (
            <div key={k} className="flex shrink-0 items-center" aria-hidden={k === 1}>
              {facts.map((f) => (
                <span key={f} className="display flex items-center whitespace-nowrap px-6 text-2xl sm:text-3xl">
                  {f}
                  <span className="ml-12 text-molten">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ───────────── STORY (scroll plays the dial) ───────────── */}
      {dial ? <Story dial={dial} /> : null}

      {/* ───────────── PROOF ───────────── */}
      <section className="border-t border-rule">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-24 sm:px-6 lg:grid-cols-2 lg:py-32">
          <Reveal>
            <RevealItem>
              <div className="label text-molten">§ proof</div>
            </RevealItem>
            <RevealItem>
              <h2 className="display mt-3 text-[clamp(2.8rem,7vw,6rem)]">
                Tested on calls it <span className="serif text-volt">never saw.</span>
              </h2>
            </RevealItem>
            <RevealItem>
              <p className="mt-4 max-w-md text-dust">
                Rules were written down first, then run once on {k3.nCalls.toLocaleString("en-US")} held-out calls by {k3.nKols} callers. Then again on{" "}
                {k3c.nCalls.toLocaleString("en-US")} later ones.
              </p>
            </RevealItem>
            <RevealItem>
              <Link href="/accuracy" className="btn btn-ghost mt-6 px-4 py-2.5 text-xs" data-cursor="proof">
                Full results <span className="arr">→</span>
              </Link>
            </RevealItem>
          </Reveal>
          <div className="panel p-6 sm:p-8">
            <div className="label mb-6">did the 24 h peak land inside the window?</div>
            <ProofBars
              rows={[
                { label: "Caller's own window", value: k3.hit, accent: true },
                { label: "Generic window, same width", value: k3.hitPooled },
              ]}
            />
            <div className="rule-t mt-6 flex flex-wrap items-baseline justify-between gap-2 pt-4">
              <span className="text-sm text-dust">
                Confirmed later: <b className="num text-bone">{pct(k3c.hit)}</b> vs <b className="num text-bone">{pct(k3c.hitPooled)}</b>
              </span>
              <CgBadge />
            </div>
          </div>
        </div>
      </section>

      {/* ───────────── WILL IT HOLD ───────────── */}
      <section className="border-t border-rule bg-ink-2">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-24 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:py-32">
          <div className="order-2 mx-auto w-full max-w-md lg:order-1">
            <HoldGauge
              bucket={null}
              cycle
              title="Example hold odds gauge"
              rates={{ low: pct(obs.low.rate), medium: pct(obs.medium.rate), high: pct(obs.high.rate) }}
            />
            <p className="label mt-4 text-center">
              how often each bucket held · {(obs.low.n + obs.medium.n + obs.high.n).toLocaleString("en-US")} later graduates, by decile
            </p>
          </div>
          <Reveal className="order-1 lg:order-2">
            <RevealItem>
              <div className="label text-molten">§ fresh off pump.fun</div>
            </RevealItem>
            <RevealItem>
              <h2 className="display mt-3 text-[clamp(3.2rem,9vw,7.5rem)]">
                Will it <span className="serif text-volt">hold?</span>
              </h2>
            </RevealItem>
            <RevealItem>
              <p className="mt-4 max-w-md text-dust">
                The moment a token graduates, Wump reads its on-chain launch and gives one word: <b className="text-molten">LOW</b>,{" "}
                <b className="text-amber">MED</b> or <b className="text-volt">HIGH</b> odds it is still above that price an hour later.
              </p>
            </RevealItem>
          </Reveal>
        </div>
      </section>

      {/* ───────────── ★ HIGH CONFIDENCE ───────────── */}
      <section className="border-t border-rule">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
          <Reveal className="max-w-3xl">
            <RevealItem>
              <div className="label text-amber">★ high-confidence</div>
            </RevealItem>
            <RevealItem>
              <h2 className="display mt-3 text-[clamp(2.8rem,7vw,6rem)]">
                When it&apos;s <span className="serif text-amber">extra sure</span>, you&apos;ll see a star.
              </h2>
            </RevealItem>
          </Reveal>
          <Reveal className="mt-12 grid gap-4 md:grid-cols-2">
            <RevealItem className="panel p-6 sm:p-8">
              <div className="label">★ caller window</div>
              <div className="mt-4 flex items-end gap-4">
                <CountUp value={HC.k3.hit * 100} suffix="%" className="display text-7xl text-amber sm:text-8xl" />
                <span className="pb-2 text-sm text-dust">
                  caught the peak
                  <br />
                  vs <b className="num text-bone">{pct(HC.k3.base)}</b> generic
                </span>
              </div>
              <p className="label mt-5">{HC.k3.n.toLocaleString("en-US")} held-out calls</p>
            </RevealItem>
            <RevealItem className="panel p-6 sm:p-8">
              <div className="label">★ likely to hold</div>
              <div className="mt-4 flex items-end gap-4">
                <CountUp value={HC.c2.held * 100} suffix="%" className="display text-7xl text-amber sm:text-8xl" />
                <span className="pb-2 text-sm text-dust">
                  held an hour later
                  <br />
                  vs <b className="num text-bone">{pct(HC.c2.all)}</b> of all launches
                </span>
              </div>
              <p className="label mt-5">{HC.c2.n} held-out graduations · small sample</p>
            </RevealItem>
          </Reveal>
        </div>
      </section>

      {/* ───────────── LIVE ───────────── */}
      <section className="border-t border-rule bg-ink-2">
        <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-24 sm:px-6 lg:flex-row lg:items-end lg:justify-between lg:py-28">
          <Reveal>
            <RevealItem>
              <div className="label flex items-center gap-2 text-volt">
                <span className="live-dot inline-block h-1.5 w-1.5 bg-volt" /> live forward test
              </div>
            </RevealItem>
            <RevealItem>
              <h2 className="display mt-3 text-[clamp(2.8rem,7vw,6rem)]">
                Every call, <span className="serif text-volt">logged before</span>
                <br /> the outcome exists.
              </h2>
            </RevealItem>
          </Reveal>
          <div className="flex flex-col items-start gap-5 lg:items-end">
            {live ? (
              <div className="flex gap-8">
                <div>
                  <CountUp value={live.logged} className="display text-6xl text-bone sm:text-7xl" />
                  <div className="label mt-1">predictions logged</div>
                </div>
                <div>
                  <CountUp value={live.resolved} className="display text-6xl text-volt sm:text-7xl" />
                  <div className="label mt-1">scored so far</div>
                </div>
              </div>
            ) : null}
            <Magnetic>
              <Link href="/track" className="btn btn-volt px-6 py-3.5 text-sm" data-cursor="track">
                See the track record <span className="arr">→</span>
              </Link>
            </Magnetic>
          </div>
        </div>
      </section>

      {/* ───────────── FINAL CTA ───────────── */}
      <section className="border-t border-rule">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:py-32">
          <h2 className="display text-[clamp(4rem,16vw,13rem)] leading-[0.82]">
            <span className="wght-hover">Your</span> <span className="wght-hover serif text-molten">turn.</span>
          </h2>
          <div className="mt-8 max-w-2xl">
            <SearchBar label="Check a Solana token (end of page)" />
          </div>
          <div className="mt-12 flex items-center justify-between gap-2">
            <span className="label">or try one</span>
            <CgBadge />
          </div>
          <Reveal className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {samples.map((s) => (
              <RevealItem key={s.mint}>
                <Link
                  href={`/t/${s.mint}`}
                  data-cursor="open"
                  className="panel group flex h-full flex-col gap-4 p-4 transition-[transform,border-color] duration-500 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-1 hover:border-bone/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="label text-molten">{s.tag}</span>
                    {s.priceUsd != null ? <span className="num text-[11px] text-dust">{fmtPrice(s.priceUsd)}</span> : null}
                  </div>
                  <div className="flex items-center gap-3">
                    <TokenLogo image={s.image} mint={s.mint} symbol={s.symbol} size={40} ringClass="ring-rule" />
                    <span className="display truncate text-3xl text-bone transition-colors group-hover:text-volt">${s.symbol.replace(/^\$+/, "")}</span>
                  </div>
                  <p className="line-clamp-3 text-xs leading-relaxed text-dust">{s.verdict}</p>
                  <span className="label mt-auto flex items-center gap-2 text-bone">
                    open <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>
                  </span>
                </Link>
              </RevealItem>
            ))}
          </Reveal>
        </div>
      </section>
    </div>
  );
}
