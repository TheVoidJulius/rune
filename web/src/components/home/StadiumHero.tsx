"use client";
// The opening screen is the product: a plan of the next fixture's stadium.
// Point at (or tap) any block and the whole screen becomes the real view from
// it, rendered in Blender. Drag to look around; one button books that block.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { formatEventDate, inr, lightingFor, type EventItem } from "@/lib/events";
import { useEvents } from "@/lib/useEvents";
import { CATEGORY_COLOR, VENUES, type Category } from "@/lib/venue";
import Countdown from "./Countdown";
import Panorama from "./Panorama";

interface MapBlock {
  id: string;
  block: string;
  stand: string;
  tier: string;
  category: Category;
  kind: "block" | "skybox";
  angle: number;
  distance: number;
}
interface Shape extends MapBlock {
  path: string;
  hasView: boolean;
}

const mapUrl = (layout: string) => layout.replace("-layout.json", "-map.json");

/** Wedges around the pitch: one ring per tier, each block as wide as the gap to its neighbours allows. */
function layoutShapes(blocks: MapBlock[], views: Set<string>): Shape[] {
  const tiers = [...new Set(blocks.map((b) => b.tier))]
    .map((t) => ({ t, d: blocks.filter((b) => b.tier === t).reduce((s, b) => s + b.distance, 0) / blocks.filter((b) => b.tier === t).length }))
    .sort((a, b) => a.d - b.d);
  const RINGS: Record<number, [number, number][]> = { 2: [[47, 69], [72, 96]], 3: [[47, 66], [69, 77], [80, 98]] };
  const rings = RINGS[tiers.length] ?? RINGS[2];
  const out: Shape[] = [];
  tiers.forEach(({ t }, ti) => {
    const [r0, r1] = rings[Math.min(ti, rings.length - 1)];
    const tier = blocks.filter((b) => b.tier === t).sort((a, b) => a.angle - b.angle);
    const gaps = tier.map((b, i) => ((tier[(i + 1) % tier.length].angle - b.angle + 360) % 360) || 360);
    const step = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    tier.forEach((b, i) => {
      const before = Math.min(gaps[(i - 1 + tier.length) % tier.length], step) / 2;
      const after = Math.min(gaps[i], step) / 2;
      out.push({ ...b, path: wedge(b.angle - before + 0.9, b.angle + after - 0.9, r0, r1), hasView: views.has(b.id) });
    });
  });
  return out;
}

function wedge(a0: number, a1: number, r0: number, r1: number) {
  const p = (r: number, a: number) => {
    const t = (a * Math.PI) / 180;
    return `${(r * Math.cos(t)).toFixed(2)} ${(-r * Math.sin(t)).toFixed(2)}`;
  };
  const large = a1 - a0 > 180 ? 1 : 0;
  // SVG's y axis points down, so counter-clockwise on the pitch is sweep 0
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 ${large} 0 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 ${large} 1 ${p(r0, a0)}Z`;
}

export default function StadiumHero() {
  const events = useEvents();
  const event = useMemo(() => events.filter((e) => !e.comingSoon).sort((a, b) => a.date.localeCompare(b.date))[0], [events]);
  return event ? <Hero key={event.id} event={event} /> : null;
}

function Hero({ event }: { event: EventItem }) {
  const reduce = useReducedMotion();
  const venue = VENUES[event.venueId];
  const viewBase = venue.views[lightingFor(event)];
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch(mapUrl(venue.layout)).then((r) => r.json() as Promise<{ blocks: MapBlock[] }>),
      fetch(`${viewBase}/index.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})) as Promise<Record<string, unknown>>,
    ]).then(([map, index]) => {
      if (!alive) return;
      const s = layoutShapes(map.blocks, new Set(Object.keys(index)));
      setShapes(s);
      // open on the most central, best-priced block that has a view
      const start = s.filter((b) => b.hasView).sort((a, b) => Math.abs(Math.abs(a.angle) - 90) - Math.abs(Math.abs(b.angle) - 90) || a.distance - b.distance)[0];
      setPicked(start?.id ?? null);
    });
    return () => {
      alive = false;
    };
  }, [venue.layout, viewBase]);

  const shown = shapes.find((b) => b.id === (preview ?? picked));
  const d = formatEventDate(event.date);
  const price = shown ? event.prices[shown.category] : 0;
  const blockName = shown ? (shown.kind === "skybox" ? shown.block : `Block ${shown.block}`) : "";

  // a short pause before swapping, so sweeping across the map doesn't load every view
  const hover = (id: string | null) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setPreview(id), id ? 90 : 250);
  };

  const move = (dir: 1 | -1) => {
    const ring = shapes.filter((b) => b.hasView && b.tier === shown?.tier).sort((a, b) => a.angle - b.angle);
    const i = ring.findIndex((b) => b.id === picked);
    if (i < 0) return;
    const next = ring[(i + dir + ring.length) % ring.length].id;
    setPicked(next);
    requestAnimationFrame(() => document.querySelector<SVGPathElement>(`[data-block="${next}"]`)?.focus());
  };

  return (
    <section aria-labelledby="hero-title" className="relative isolate -mt-[76px] min-h-[100svh] overflow-hidden bg-night">
      {/* the view from the chosen block fills the screen */}
      <AnimatePresence initial={false}>
        {shown && (
          <motion.div
            key={shown.id}
            className="absolute inset-0 -z-10"
            initial={{ opacity: 0, filter: reduce ? "none" : "blur(6px)" }}
            animate={{ opacity: 1, filter: "blur(0px)", transition: { duration: reduce ? 0.2 : 0.4, ease: [0.23, 1, 0.32, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.15 } }}
          >
            <Panorama src={`${viewBase}/${shown.id}.jpg`} drift={!reduce} label={`The view from ${shown.stand}, ${blockName}, looking at the pitch. Drag to look around.`} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(11_22_80/0.92)_0%,rgb(11_22_80/0.55)_38%,rgb(11_22_80/0.1)_62%,rgb(11_22_80/0.5)_100%)] max-lg:bg-[linear-gradient(180deg,rgb(11_22_80/0.7)_0%,rgb(11_22_80/0.25)_40%,rgb(11_22_80/0.95)_78%)]" />

      <div className="pointer-events-none mx-auto grid min-h-[100svh] w-full max-w-[1240px] gap-8 px-5 pb-28 pt-24 md:px-8 lg:grid-cols-[1fr_440px] lg:items-center lg:pb-14 lg:pt-28">
        <div className="pointer-events-auto max-w-xl lg:self-center">
          <p className="text-[1.05rem] font-semibold text-flood/85">
            {d.weekdayLong} {Number(d.day)} {d.monthLong}, {d.time}. {event.venue}, {event.city}
          </p>
          <h1 id="hero-title" className="signage mt-3 text-[clamp(4.2rem,9.5vw,8.6rem)] leading-[0.84] [text-shadow:0_6px_40px_rgb(11_22_80/0.55)]">
            {event.headline[0]}
            <br />
            {event.headline[1]}
          </h1>
          <div className="mt-7">
            <Countdown to={event.date} />
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-center lg:items-stretch">
          <div className="max-lg:order-2 max-lg:mt-6">
            <StadiumMap shapes={shapes} picked={picked} preview={preview} onHover={hover} onPick={setPicked} onMove={move} prices={event.prices} />
          </div>

          <div className="mt-4 w-full max-lg:order-1 max-lg:mt-0 max-w-[440px] rounded-[22px] bg-night/80 p-4 ring-1 ring-flood/10 backdrop-blur-xl">
            <AnimatePresence mode="wait" initial={false}>
              {shown ? (
                <motion.div key={shown.id} initial={{ opacity: 0, y: reduce ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="flex items-center justify-between gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
                  <div className="min-w-0">
                    <p className="signage truncate text-[2rem]">{blockName}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-sm text-dim">
                      <span className="shrink-0 rounded-full px-2 py-px text-xs font-bold text-ink" style={{ background: CATEGORY_COLOR[shown.category] }}>
                        {shown.category}
                      </span>
                      <span className="truncate">
                        {shown.stand}, {shown.tier.toLowerCase()}
                      </span>
                    </p>
                  </div>
                  <Link
                    href={`/event/${event.id}?block=${encodeURIComponent(shown.id)}`}
                    className="press flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-full bg-score py-2 pl-5 pr-2 font-bold text-score-ink"
                  >
                    <span className="leading-tight">
                      Pick a seat here
                      <span className="tabular block text-xs font-semibold opacity-75">{inr(price)} each</span>
                    </span>
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-score-ink text-score" aria-hidden>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                    </span>
                  </Link>
                </motion.div>
              ) : (
                <p className="py-3 text-sm text-dim">Loading the stadium plan</p>
              )}
            </AnimatePresence>
          </div>
          <p className="mt-3 text-center text-sm text-flood/70 max-lg:hidden">Point at a block to see its view. Drag the view to look around.</p>
        </div>
      </div>
    </section>
  );
}

function StadiumMap({
  shapes,
  picked,
  preview,
  onHover,
  onPick,
  onMove,
  prices,
}: {
  shapes: Shape[];
  picked: string | null;
  preview: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  onMove: (dir: 1 | -1) => void;
  prices: Record<Category, number>;
}) {
  const reduce = useReducedMotion();
  const active = preview ?? picked;
  return (
    <svg
      viewBox="-104 -104 208 208"
      role="group"
      aria-label="Stadium plan. Choose a block to see the view from it."
      className="w-[min(88vw,440px)] overflow-visible drop-shadow-[0_20px_40px_rgb(5_10_40/0.6)]"
      onPointerLeave={() => onHover(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), onMove(-1));
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), onMove(1));
      }}
    >
      <circle r="101" className="fill-night/75" />
      {/* the playing field */}
      <ellipse rx="42" ry="40" className="fill-[#2f7d3a]" />
      <ellipse rx="42" ry="40" className="fill-none stroke-flood/30" strokeWidth="0.6" />
      <rect x="-2.2" y="-9" width="4.4" height="18" rx="0.8" className="fill-[#d8c49a]" />
      {shapes.map((b) => {
        const on = b.id === active;
        const isPicked = b.id === picked;
        return (
          <motion.path
            key={b.id}
            d={b.path}
            data-block={b.id}
            role={b.hasView ? "button" : undefined}
            tabIndex={b.hasView ? (isPicked ? 0 : -1) : undefined}
            aria-pressed={b.hasView ? isPicked : undefined}
            aria-label={`${b.stand}, ${b.kind === "skybox" ? b.block : `block ${b.block}`}, ${b.category}, ${prices[b.category]} rupees${b.hasView ? "" : ". No view yet"}`}
            fill={CATEGORY_COLOR[b.category]}
            initial={false}
            animate={{ opacity: on ? 1 : b.hasView ? 0.62 : 0.2, scale: on && !reduce ? 1.045 : 1 }}
            transition={{ duration: 0.18 }}
            style={{ transformBox: "view-box", transformOrigin: "0px 0px" }}
            className={`outline-none ${b.hasView ? "cursor-pointer" : ""} ${isPicked ? "stroke-score" : "stroke-transparent"} focus-visible:stroke-flood`}
            strokeWidth={isPicked ? 1.6 : 1}
            onPointerEnter={() => b.hasView && onHover(b.id)}
            onClick={() => b.hasView && onPick(b.id)}
            onKeyDown={(e) => {
              if (b.hasView && (e.key === "Enter" || e.key === " ")) (e.preventDefault(), onPick(b.id));
            }}
          />
        );
      })}
    </svg>
  );
}
