"use client";
// The home page opens on a real seat: a Cycles-rendered 360° panorama from
// one block, draggable, with the seat's address as the headline.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CATEGORY_COLOR, type Category } from "@/lib/venue";
import { inr } from "@/lib/events";

export interface HeroSeat {
  block: string; // panorama file id, e.g. "L13"
  label: string; // block as printed on the ticket, e.g. "L13"
  stand: string;
  tier: string;
  category: Category;
  row: string;
  seat: number;
  price: number;
}

export default function SeatViewHero({ seats }: { seats: HeroSeat[] }) {
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const s = seats[active];

  return (
    <section aria-label="View from a seat" className="relative h-[86svh] min-h-[560px] w-full overflow-hidden bg-night">
      <AnimatePresence initial={false}>
        <motion.div
          key={s.block}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.9, ease: "easeOut" }}
        >
          <Panorama src={`/views/${s.block}.jpg`} drift={!reduce} />
        </motion.div>
      </AnimatePresence>

      {/* legibility: the sky at the top and the seats at the bottom fall away into night */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-night/80 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[48%] bg-gradient-to-t from-night via-night/55 to-transparent" />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto flex max-w-[1240px] flex-col gap-8 px-5 pb-10 md:flex-row md:items-end md:justify-between md:px-8 md:pb-14">
        <div className="max-w-2xl">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={s.block}
              className="signage text-[clamp(4rem,12vw,8.75rem)] font-extrabold [text-shadow:0_4px_40px_rgb(10_16_34/0.55)] md:whitespace-nowrap"
              initial={{ opacity: 0, y: reduce ? 0 : 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -10 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              Row {s.row}, Seat {s.seat}
            </motion.h1>
          </AnimatePresence>
          <p className="mt-4 max-w-md text-[1.0625rem] leading-relaxed text-flood/90 [text-shadow:0_1px_16px_rgb(10_16_34/0.9)]">
            The view from that seat, rendered from our 3D model of Riverside Oval. Pick any seat and you&apos;ll see its view before you pay.
          </p>
          <p className="mt-2 text-sm text-dim">Drag the picture to look around.</p>
        </div>

        <fieldset className="pointer-events-auto w-full shrink-0 md:w-[340px]">
          <legend className="mb-2 text-sm text-dim">Try another seat</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {seats.map((h, i) => {
              const on = i === active;
              return (
                <button
                  key={h.block}
                  onClick={() => setActive(i)}
                  aria-pressed={on}
                  className={`rounded-[10px] border px-3 py-2.5 text-left transition-colors ${on ? "border-flood/70 bg-flood/10" : "border-line bg-night/60 hover:border-[#36446b]"}`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[h.category] }} aria-hidden />
                    {h.category}
                    <span className="tabular ml-auto font-normal text-dim">{inr(h.price)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-dim">
                    {h.stand}, block {h.label}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>
    </section>
  );
}

/**
 * Equirectangular panorama shown as a wrapping strip around the horizon.
 * The middle column faces the pitch; dragging (or a slow drift) pans it.
 */
function Panorama({ src, drift }: { src: string; drift: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const x = useRef(0);
  const drag = useRef<{ start: number; from: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      if (drift && !drag.current) x.current -= dt * 0.012;
      if (el.current) el.current.style.backgroundPositionX = `calc(50% + ${x.current}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drift]);

  return (
    <div
      ref={el}
      role="img"
      aria-label="360 degree view from the seat, looking at the pitch"
      className="absolute inset-0 cursor-grab touch-pan-y [--pano-y:72%] [--pano-zoom:125%] active:cursor-grabbing md:[--pano-y:58%] md:[--pano-zoom:165%]"
      style={{
        backgroundImage: `url(${src})`,
        // taller than the box so the strip stays near the horizon, where the projection looks natural
        backgroundSize: "auto var(--pano-zoom)",
        backgroundPositionY: "var(--pano-y)",
        backgroundRepeat: "repeat-x",
      }}
      onPointerDown={(e) => {
        drag.current = { start: e.clientX, from: x.current };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current) x.current = drag.current.from + (e.clientX - drag.current.start) * 1.4;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}
