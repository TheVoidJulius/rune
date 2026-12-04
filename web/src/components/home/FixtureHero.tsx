"use client";
// The next fixture, as one big colour block: the matchup set huge, the
// stadium (a Blender render) sitting in front of the type and breaking out
// of the card, and one way in.
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { artFor, formatEventDate, inr } from "@/lib/events";
import { useEvents } from "@/lib/useEvents";

export default function FixtureHero() {
  const reduce = useReducedMotion();
  const e = useEvents()
    .filter((x) => !x.comingSoon)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!e) return null;
  const d = formatEventDate(e.date);
  const from = Math.min(...Object.entries(e.prices).filter(([c]) => c !== "VIP").map(([, p]) => p));

  return (
    <section aria-labelledby="next-title" className="mx-auto w-full max-w-[1240px] px-3 pt-3 md:px-8">
      <div className="relative isolate overflow-hidden rounded-[36px] px-6 pb-6 pt-7 text-ink md:rounded-[44px] md:px-12 md:pb-10 md:pt-10" style={{ background: e.block }}>
        <p className="relative z-0 text-center text-base font-semibold md:text-lg">
          Next up, {d.weekdayLong} {Number(d.day)} {d.monthLong}
        </p>

        {/* the matchup, set behind the stadium */}
        <motion.h1
          id="next-title"
          className="signage relative z-0 mt-3 text-center text-[clamp(4.6rem,17vw,15.5rem)] leading-[0.82]"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
        >
          {e.headline[0]}
          <br />
          {e.headline[1]}
        </motion.h1>

        {/* the stadium, in front of the type */}
        <motion.div
          className="pointer-events-none relative z-10 -mt-[clamp(3rem,11.5vw,10rem)] flex justify-center"
          initial={reduce ? false : { opacity: 0, y: 60, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.15, ease: [0.2, 0.7, 0.2, 1] }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={artFor(e)} alt={`${e.venue}, rendered in 3D`} className="w-[min(100%,980px)] drop-shadow-[0_40px_40px_rgba(11,22,80,0.38)]" />
        </motion.div>

        <div className="relative z-20 mt-2 flex flex-col gap-4 md:-mt-10 md:flex-row md:items-end md:justify-between">
          <p className="max-w-sm text-[1.05rem] font-medium leading-snug">
            {d.time} at {e.venue}, {e.city}. Fly into the stadium, pick your exact seat and see the view from it before you pay.
          </p>
          <Link
            href={`/event/${e.id}`}
            className="flex items-center justify-between gap-6 self-start rounded-full bg-ink py-2 pl-6 pr-2 text-flood transition-transform hover:scale-[1.02] md:self-auto"
          >
            <span>
              <span className="block text-lg font-bold leading-tight">Choose your seat</span>
              <span className="block text-sm text-dim">from {inr(from)}</span>
            </span>
            <span className="grid h-12 w-12 place-items-center rounded-full bg-score text-score-ink" aria-hidden>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
