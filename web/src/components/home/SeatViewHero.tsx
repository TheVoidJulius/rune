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
    <section aria-labelledby="view-title" className="mx-auto w-full max-w-[1240px] px-3 md:px-8">
      <div className="relative isolate h-[78svh] min-h-[540px] overflow-hidden rounded-[36px] bg-stand md:rounded-[44px]">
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
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-night/70 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-night via-night/60 to-transparent" />

        <div className="pointer-events-none absolute inset-x-0 top-0 p-6 md:p-10">
          <h2 id="view-title" className="signage text-[clamp(3rem,7vw,6rem)] [text-shadow:0_4px_30px_rgb(11_22_80/0.6)]">
            See it before
            <br />
            you buy it
          </h2>
        </div>

        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-5 p-6 md:flex-row md:items-end md:justify-between md:p-10">
          <div className="pointer-events-none max-w-md">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={s.block}
                className="signage text-[clamp(2.6rem,6vw,4.5rem)] text-score"
                initial={{ opacity: 0, y: reduce ? 0 : 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -8 }}
                transition={{ duration: 0.3 }}
              >
                Row {s.row}, Seat {s.seat}
              </motion.p>
            </AnimatePresence>
            <p className="mt-2 text-[1.02rem] leading-relaxed text-flood/90">
              This is the real view from {s.stand}, block {s.label}, rendered from our 3D model. Every block has one. Drag to look around.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 md:max-w-[420px] md:justify-end" role="group" aria-label="Try another seat">
            {seats.map((h, i) => (
              <button key={h.block} onClick={() => setActive(i)} aria-pressed={i === active} className="chip">
                <span className="h-8 w-8 rounded-full" style={{ background: CATEGORY_COLOR[h.category] }} aria-hidden />
                {h.category}
                <span className="tabular font-medium opacity-70">{inr(h.price)}</span>
              </button>
            ))}
          </div>
        </div>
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
