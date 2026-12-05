"use client";
// Time to kick-off, set like a stadium clock: each digit rolls when it changes.
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const UNITS = [
  ["days", 86_400_000],
  ["hours", 3_600_000],
  ["min", 60_000],
  ["sec", 1000],
] as const;

export default function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const target = Date.parse(to);
  let left = Math.max(0, target - (now ?? target));
  const parts = UNITS.map(([label, ms]) => {
    const n = Math.floor(left / ms);
    left -= n * ms;
    return { label, value: String(n).padStart(2, "0") };
  });

  return (
    <div role="timer" aria-label={now ? `${parts[0].value} days, ${parts[1].value} hours and ${parts[2].value} minutes to go` : "Time to the start"} className="flex items-start gap-1 sm:gap-1.5">
      {parts.map((p, i) => (
        <div key={p.label} className="flex items-start gap-1.5">
          {i > 0 && <span className="signage pt-1.5 text-[1.7rem] text-flood/40 sm:text-[2.1rem]" aria-hidden>:</span>}
          <div className="text-center">
            <div className="flex gap-[3px]" aria-hidden>
              {p.value.split("").map((d, k) => (
                <Digit key={k} d={now === null ? "–" : d} />
              ))}
            </div>
            <span className="mt-1 block text-xs font-semibold text-dim">{p.label}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Digit({ d }: { d: string }) {
  const reduce = useReducedMotion();
  return (
    <span className="relative grid h-[2.9rem] w-[1.75rem] sm:h-[3.3rem] sm:w-[2.15rem] place-items-center overflow-hidden rounded-[8px] bg-night/70 ring-1 ring-flood/10 backdrop-blur-md">
      <span className="absolute inset-x-0 top-1/2 h-px bg-night/80" aria-hidden />
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={d}
          className="signage tabular text-[2rem] text-score sm:text-[2.35rem]"
          initial={reduce ? false : { y: "-70%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduce ? { opacity: 0 } : { y: "70%", opacity: 0 }}
          transition={{ duration: 0.32, ease: [0.3, 0.7, 0.2, 1] }}
        >
          {d}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
